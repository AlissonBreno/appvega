import { createHash, randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { type Me, MeSchema, newId } from '@vega/domain';
import { ApiException } from '../common/api-exception.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AccessTokenPayload } from './jwt.guard.js';
import { LoginAttemptsService } from './login-attempts.service.js';
import { hashPassword, verifyPassword } from './password.js';
import { type Db, RefreshTokensRepository } from './refresh-tokens.repository.js';

export const REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;
/** Janela em que um token já rotacionado ainda pode ser reapresentado sem indicar roubo. */
export const REFRESH_REUSE_GRACE_MS = 30_000;
export const INVALID_CREDENTIALS_MESSAGE = 'E-mail ou senha incorretos';
export const INVALID_SESSION_MESSAGE = 'Sessão inválida ou expirada';
export const WRONG_CURRENT_PASSWORD_MESSAGE = 'Senha atual incorreta';

/** O token de renovação tem 256 bits aleatórios; no banco fica só o SHA-256 dele. */
export const hashRefreshToken = (raw: string) => createHash('sha256').update(raw).digest('hex');

const isoDay = (date: Date) => date.toISOString().slice(0, 10);

export interface Session {
  accessToken: string;
  rawRefresh: string;
}

type RefreshOutcome = { ok: true; session: Session } | { ok: false };

const invalidSession = () => new ApiException('UNAUTHORIZED', INVALID_SESSION_MESSAGE);

@Injectable()
export class AuthService {
  // Hash descartável para verificar senhas de e-mails inexistentes no mesmo tempo dos existentes.
  private dummyHash?: Promise<string>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly attempts: LoginAttemptsService,
    private readonly refreshTokens: RefreshTokensRepository,
  ) {}

  async login(email: string, password: string, ip: string): Promise<Session & { user: Me }> {
    // O bloqueio vem antes da senha: com 5 falhas, nem a senha certa entra.
    if (this.attempts.isBlocked(email, ip)) {
      throw new ApiException('TOO_MANY_REQUESTS', 'Muitas tentativas. Tente novamente mais tarde.');
    }

    // Reserva a tentativa já como falha, sem nenhum await entre a checagem e o registro.
    const reservedAt = this.attempts.registerFailure(email, ip);

    try {
      const user = await this.prisma.user.findUnique({ where: { email } });
      const valid = user
        ? await verifyPassword(user.passwordHash, password)
        : await this.verifyDummy(password);

      if (!user || !valid) {
        throw new ApiException('UNAUTHORIZED', INVALID_CREDENTIALS_MESSAGE);
      }

      // A senha pode ter sido trocada depois da verificação: a sessão só nasce se o hash
      // ainda for o mesmo, com o usuário travado. A troca em curso revoga esta família.
      const session = await this.prisma.$transaction(async (tx) => {
        await this.refreshTokens.lockUser(user.id, tx);
        const fresh = await tx.user.findUnique({
          where: { id: user.id },
          select: { passwordHash: true },
        });
        if (!fresh || fresh.passwordHash !== user.passwordHash) {
          throw new ApiException('UNAUTHORIZED', INVALID_CREDENTIALS_MESSAGE);
        }
        return this.issueSession(user.id, newId(), { db: tx });
      });

      this.attempts.reset(email);
      this.attempts.releaseIp(ip, reservedAt);
      return { ...session, user: await this.me(user.id) };
    } catch (error) {
      // Senha errada ou sessão recusada continuam contando. Falha de banco ou de hash, não.
      if (!(error instanceof ApiException)) this.attempts.release(email, ip, reservedAt);
      throw error;
    }
  }

  /**
   * Abre uma sessão: grava um refresh token novo (só o hash) na família recebida ou numa
   * família nova, e assina o token de acesso `{sub, fam}`. `tokenId` e `db` permitem gravar
   * o token dentro de uma transação, com um id já referenciado em `replaced_by`.
   */
  async issueSession(
    userId: string,
    familyId: string = newId(),
    { tokenId = newId(), db }: { tokenId?: string; db?: Db } = {},
  ): Promise<Session> {
    const rawRefresh = randomBytes(32).toString('base64url');
    await this.refreshTokens.create(
      {
        id: tokenId,
        userId,
        familyId,
        tokenHash: hashRefreshToken(rawRefresh),
        expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MS),
      },
      db,
    );
    const payload: AccessTokenPayload = { sub: userId, fam: familyId };
    return { accessToken: await this.jwt.signAsync(payload), rawRefresh };
  }

  /**
   * Renova a sessão a partir do refresh token cru (cookie):
   * - token ativo: é marcado como rotacionado (`revoked_at`, `replaced_by`) e um novo é
   *   emitido na mesma família, na mesma transação;
   * - token já rotacionado há no máximo 30 s, com a família ainda ativa: emite outro na mesma
   *   família, sem revogar nada (abas simultâneas, resposta perdida na rede);
   * - rotacionado há mais de 30 s: indica roubo, revoga a família inteira e responde 401;
   * - desconhecido, vencido ou revogado por logout/troca de senha: 401.
   */
  async refresh(raw: string | undefined): Promise<Session> {
    if (!raw) throw invalidSession();
    const tokenHash = hashRefreshToken(raw);
    const now = new Date();

    // Descobre a família para travá-la; o estado que vale é o relido dentro do lock.
    const found = await this.refreshTokens.findByHash(tokenHash);
    if (!found) throw invalidSession();

    const outcome = await this.prisma.$transaction(async (tx): Promise<RefreshOutcome> => {
      await this.refreshTokens.lockFamily(found.userId, found.familyId, tx);
      let token = await this.refreshTokens.findByHash(tokenHash, tx);
      if (!token || token.expiresAt <= now) return { ok: false };

      if (token.revokedAt === null) {
        const tokenId = newId();
        if (await this.refreshTokens.markRotated(token.id, tokenId, now, tx)) {
          const session = await this.issueSession(token.userId, token.familyId, {
            tokenId,
            db: tx,
          });
          return { ok: true, session };
        }
        // Não deveria acontecer com o lock da família; por segurança, relê o estado
        // confirmado e segue a regra de reuso.
        token = await this.refreshTokens.findByHash(tokenHash, tx);
        if (!token?.revokedAt) return { ok: false };
      }

      // Revogado sem `replaced_by`: logout ou troca de senha, nunca uma rotação.
      if (token.replacedBy === null) return { ok: false };

      const withinGrace = now.getTime() - token.revokedAt.getTime() <= REFRESH_REUSE_GRACE_MS;
      if (withinGrace && (await this.refreshTokens.isFamilyActive(token.familyId, now, tx))) {
        const session = await this.issueSession(token.userId, token.familyId, { db: tx });
        return { ok: true, session };
      }

      if (!withinGrace) await this.refreshTokens.revokeFamily(token.familyId, now, tx);
      return { ok: false };
    });

    // A revogação da família (roubo) precisa ser confirmada: o 401 sai fora da transação.
    if (!outcome.ok) throw invalidSession();
    return outcome.session;
  }

  /** Revoga a família do refresh token recebido. Sem token ou com token desconhecido, nada faz. */
  async logout(raw: string | undefined): Promise<void> {
    if (!raw) return;
    const token = await this.refreshTokens.findByHash(hashRefreshToken(raw));
    if (!token) return;
    // O lock espera uma renovação em curso terminar: assim o UPDATE enxerga o token que ela
    // acabou de inserir.
    await this.prisma.$transaction(async (tx) => {
      await this.refreshTokens.lockFamily(token.userId, token.familyId, tx);
      await this.refreshTokens.revokeFamily(token.familyId, new Date(), tx);
    });
  }

  /**
   * Troca a senha conferindo a atual. Senha atual errada é erro de validação (400), nunca 401,
   * para não disparar a renovação automática no cliente. Revoga as outras famílias do usuário
   * e mantém a da sessão atual.
   */
  async changePassword(
    userId: string,
    familyId: string,
    currentPassword: string,
    newPassword: string,
    ip: string,
  ): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw invalidSession();

    // O mesmo orçamento do login (5 falhas / 15 min, por e-mail e por IP).
    if (this.attempts.isBlocked(user.email, ip)) {
      throw new ApiException('TOO_MANY_REQUESTS', 'Muitas tentativas. Tente novamente mais tarde.');
    }
    const reservedAt = this.attempts.registerFailure(user.email, ip);

    let valid = false;
    try {
      valid = await verifyPassword(user.passwordHash, currentPassword);
    } catch (error) {
      this.attempts.release(user.email, ip, reservedAt);
      throw error;
    }
    if (!valid) {
      throw new ApiException('VALIDATION', WRONG_CURRENT_PASSWORD_MESSAGE, {
        currentPassword: WRONG_CURRENT_PASSWORD_MESSAGE,
      });
    }

    this.attempts.reset(user.email);
    this.attempts.releaseIp(ip, reservedAt);

    const passwordHash = await hashPassword(newPassword);
    await this.prisma.$transaction(async (tx) => {
      await this.refreshTokens.lockUser(userId, tx);
      await tx.user.update({ where: { id: userId }, data: { passwordHash } });
      await this.refreshTokens.revokeOtherFamilies(userId, familyId, new Date(), tx);
    });
  }

  private async me(userId: string): Promise<Me> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: { weights: { orderBy: { date: 'desc' }, take: 1 } },
    });
    const latest = user.weights[0];
    // O parse descarta qualquer campo fora do contrato (nunca devolve o password_hash).
    return MeSchema.parse({
      id: user.id,
      email: user.email,
      name: user.name,
      sex: user.sex,
      birthDate: user.birthDate ? isoDay(user.birthDate) : null,
      heightCm: user.heightCm,
      activityLevel: user.activityLevel,
      theme: user.theme,
      createdAt: user.createdAt.toISOString(),
      latestWeight: latest
        ? { date: isoDay(latest.date), weightKg: latest.weightKg.toNumber() }
        : null,
    });
  }

  private async verifyDummy(password: string): Promise<false> {
    this.dummyHash ??= hashPassword(randomBytes(32).toString('base64url'));
    await verifyPassword(await this.dummyHash, password);
    return false;
  }
}
