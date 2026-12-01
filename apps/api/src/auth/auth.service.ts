import { createHash, randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { type Me, MeSchema, newId } from '@vega/domain';
import { ApiException } from '../common/api-exception.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AccessTokenPayload } from './jwt.guard.js';
import { LoginAttemptsService } from './login-attempts.service.js';
import { hashPassword, verifyPassword } from './password.js';

export const REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const INVALID_CREDENTIALS_MESSAGE = 'E-mail ou senha incorretos';

/** O token de renovação tem 256 bits aleatórios; no banco fica só o SHA-256 dele. */
export const hashRefreshToken = (raw: string) => createHash('sha256').update(raw).digest('hex');

const isoDay = (date: Date) => date.toISOString().slice(0, 10);

export interface Session {
  accessToken: string;
  rawRefresh: string;
}

@Injectable()
export class AuthService {
  // Hash descartável para verificar senhas de e-mails inexistentes no mesmo tempo dos existentes.
  private dummyHash?: Promise<string>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly attempts: LoginAttemptsService,
  ) {}

  async login(email: string, password: string, ip: string): Promise<Session & { user: Me }> {
    // O bloqueio vem antes da senha: com 5 falhas, nem a senha certa entra.
    if (this.attempts.isBlocked(email, ip)) {
      throw new ApiException('TOO_MANY_REQUESTS', 'Muitas tentativas. Tente novamente mais tarde.');
    }

    // Reserva a tentativa já como falha, sem nenhum await entre a checagem e o registro.
    const reservedAt = this.attempts.registerFailure(email, ip);

    const user = await this.prisma.user.findUnique({ where: { email } });
    const valid = user
      ? await verifyPassword(user.passwordHash, password)
      : await this.verifyDummy(password);

    if (!user || !valid) {
      throw new ApiException('UNAUTHORIZED', INVALID_CREDENTIALS_MESSAGE);
    }

    this.attempts.reset(email);
    this.attempts.releaseIp(ip, reservedAt);
    const session = await this.issueSession(user.id);
    return { ...session, user: await this.me(user.id) };
  }

  /**
   * Abre uma sessão: grava um refresh token novo (só o hash) na família recebida ou numa
   * família nova, e assina o token de acesso `{sub, fam}`.
   */
  async issueSession(userId: string, familyId: string = newId()): Promise<Session> {
    const rawRefresh = randomBytes(32).toString('base64url');
    await this.prisma.refreshToken.create({
      data: {
        id: newId(),
        userId,
        familyId,
        tokenHash: hashRefreshToken(rawRefresh),
        expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MS),
      },
    });
    const payload: AccessTokenPayload = { sub: userId, fam: familyId };
    return { accessToken: await this.jwt.signAsync(payload), rawRefresh };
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
