import { JwtService } from '@nestjs/jwt';
import { ApiErrorSchema, newId, RefreshResponseSchema } from '@vega/domain';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { hashRefreshToken } from '../src/auth/auth.service.js';
import { LoginAttemptsService } from '../src/auth/login-attempts.service.js';
import { RefreshTokensRepository } from '../src/auth/refresh-tokens.repository.js';
import { hashPassword } from '../src/auth/password.js';
import { env } from '../src/config/env.js';
import { createTestApp } from './support/app.js';
import { resetDb } from './support/db.js';

const EMAIL = 'ana@vega.test';
const PASSWORD = 'senha-correta-123';
const NEW_PASSWORD = 'senha-nova-456';
const EVIL_ORIGIN = 'https://evil.example';

interface Session {
  accessToken: string;
  cookie: string;
}

const setCookies = (res: { headers: Record<string, unknown> }) =>
  (res.headers['set-cookie'] as string[] | undefined) ?? [];

/** Valor cru do cookie `vega_rt` devolvido na resposta (undefined se não houver). */
const rtFrom = (res: { headers: Record<string, unknown> }) => {
  const header = setCookies(res).find((c) => c.startsWith('vega_rt='));
  if (!header) return undefined;
  return decodeURIComponent(header.split(';')[0]!.slice('vega_rt='.length));
};

const expectClearedCookie = (res: { headers: Record<string, unknown> }) => {
  const header = setCookies(res).find((c) => c.startsWith('vega_rt='));
  expect(header).toBeDefined();
  expect(header).toMatch(/^vega_rt=;/);
  expect(header).toContain('Path=/api/v1/auth');
  expect(header).toContain('Expires=Thu, 01 Jan 1970 00:00:00 GMT');
};

describe('sessão: /auth/refresh, /auth/logout e /auth/password', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>;
  let userId: string;
  let passwordHash: string;

  const login = async (password = PASSWORD): Promise<Session> => {
    const res = await ctx.http.post('/api/v1/auth/login').send({ email: EMAIL, password });
    expect(res.status).toBe(200);
    return {
      accessToken: (res.body as { accessToken: string }).accessToken,
      cookie: rtFrom(res)!,
    };
  };

  const refresh = (cookie: string | undefined, origin: string | null = env.APP_ORIGIN) => {
    let req = ctx.http.post('/api/v1/auth/refresh');
    if (origin !== null) req = req.set('Origin', origin);
    if (cookie !== undefined) req = req.set('Cookie', `vega_rt=${cookie}`);
    return req;
  };

  const logout = (cookie: string | undefined, origin: string | null = env.APP_ORIGIN) => {
    let req = ctx.http.post('/api/v1/auth/logout');
    if (origin !== null) req = req.set('Origin', origin);
    if (cookie !== undefined) req = req.set('Cookie', `vega_rt=${cookie}`);
    return req;
  };

  const changePassword = (accessToken: string | undefined, body: object, ip?: string) => {
    let req = ctx.http.post('/api/v1/auth/password');
    if (accessToken) req = req.set('Authorization', `Bearer ${accessToken}`);
    if (ip) req = req.set('x-forwarded-for', ip);
    return req.send(body);
  };

  const rowOf = (raw: string) =>
    ctx.prisma.refreshToken.findUniqueOrThrow({ where: { tokenHash: hashRefreshToken(raw) } });

  /**
   * Força a sobreposição: o refresh pausa na transação logo antes de gravar o token novo (a
   * rotação do antigo já foi feita), `other` é disparada e ganha tempo para chegar ao banco,
   * e só então o refresh continua.
   */
  const whileRefreshInserting = async <T>(
    cookie: string,
    other: () => PromiseLike<T>,
  ): Promise<[Awaited<ReturnType<typeof refresh>>, T]> => {
    const repo = ctx.app.get(RefreshTokensRepository);
    const create = repo.create.bind(repo);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    let reached!: () => void;
    const atInsert = new Promise<void>((resolve) => (reached = resolve));
    vi.spyOn(repo, 'create').mockImplementationOnce(async (data, db) => {
      reached();
      await gate;
      return create(data, db);
    });

    const renewed = Promise.resolve(refresh(cookie));
    await atInsert;
    const concurrent = Promise.resolve(other());
    await new Promise((resolve) => setTimeout(resolve, 500));
    release();
    return Promise.all([renewed, concurrent]);
  };

  beforeAll(async () => {
    ctx = await createTestApp();
    passwordHash = await hashPassword(PASSWORD);
  });

  beforeEach(async () => {
    await resetDb(ctx.prisma);
    ctx.app.get(LoginAttemptsService).clear();
    userId = newId();
    await ctx.prisma.user.create({
      data: { id: userId, email: EMAIL, passwordHash, name: 'Ana' },
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  describe('POST /auth/refresh', () => {
    it('com cookie e Origin válidos devolve um novo accessToken e um novo cookie', async () => {
      const session = await login();

      const res = await refresh(session.cookie);

      expect(res.status).toBe(200);
      const body = RefreshResponseSchema.parse(res.body);
      expect(Object.keys(res.body as object)).toEqual(['accessToken']);
      const newCookie = rtFrom(res);
      expect(newCookie).toBeDefined();
      expect(newCookie).not.toBe(session.cookie);
      const header = setCookies(res).find((c) => c.startsWith('vega_rt='))!;
      expect(header).toContain('HttpOnly');
      expect(header).toContain('SameSite=Strict');
      expect(header).toContain('Path=/api/v1/auth');
      expect(header).toContain(`Max-Age=${30 * 24 * 60 * 60}`);

      // O token antigo fica revogado e aponta para o novo, na mesma família.
      const oldRow = await rowOf(session.cookie);
      const newRow = await rowOf(newCookie!);
      expect(oldRow.revokedAt).not.toBeNull();
      expect(oldRow.replacedBy).toBe(newRow.id);
      expect(newRow.familyId).toBe(oldRow.familyId);
      expect(newRow.revokedAt).toBeNull();

      const payload = ctx.app.get(JwtService).decode<{ sub: string; fam: string }>(
        body.accessToken,
      );
      expect(payload).toMatchObject({ sub: userId, fam: oldRow.familyId });

      // O novo token de acesso abre rotas protegidas.
      const me = await ctx.http
        .get('/api/v1/__test/protected')
        .set('Authorization', `Bearer ${body.accessToken}`);
      expect(me.status).toBe(200);
    });

    it('reusar o cookie antigo 31 s depois responde 401 e revoga a família inteira', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      const session = await login();
      const first = await refresh(session.cookie);
      expect(first.status).toBe(200);
      const newCookie = rtFrom(first)!;

      vi.setSystemTime(Date.now() + 31_000);
      const reuse = await refresh(session.cookie);

      expect(reuse.status).toBe(401);
      expect(ApiErrorSchema.parse(reuse.body).error.code).toBe('UNAUTHORIZED');
      expectClearedCookie(reuse);

      const afterTheft = await refresh(newCookie);
      expect(afterTheft.status).toBe(401);

      const rows = await ctx.prisma.refreshToken.findMany({ where: { userId } });
      expect(rows.every((row) => row.revokedAt !== null)).toBe(true);
    });

    it('reusar o cookie antigo dentro de 30 s responde 200 e a família continua válida', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      const session = await login();
      const first = await refresh(session.cookie);
      expect(first.status).toBe(200);
      const firstCookie = rtFrom(first)!;

      vi.setSystemTime(Date.now() + 29_000);
      const reuse = await refresh(session.cookie);

      expect(reuse.status).toBe(200);
      RefreshResponseSchema.parse(reuse.body);
      const reuseCookie = rtFrom(reuse)!;
      expect(reuseCookie).toBeDefined();
      expect(reuseCookie).not.toBe(firstCookie);
      expect((await rowOf(reuseCookie)).familyId).toBe((await rowOf(session.cookie)).familyId);

      // Nada foi revogado: os dois cookies emitidos continuam renovando.
      expect((await refresh(firstCookie)).status).toBe(200);
      expect((await refresh(reuseCookie)).status).toBe(200);
    });

    it('duas renovações simultâneas com o mesmo cookie respondem 200 e a família continua válida', async () => {
      const session = await login();

      const [a, b] = await Promise.all([refresh(session.cookie), refresh(session.cookie)]);

      expect(a.status).toBe(200);
      expect(b.status).toBe(200);
      const cookieA = rtFrom(a)!;
      const cookieB = rtFrom(b)!;
      expect(cookieA).not.toBe(cookieB);

      // Uma só rotação registrada: o original aponta para exatamente um dos novos, e a família
      // tem 3 linhas (original + rotação + uma emissão na tolerância).
      const original = await rowOf(session.cookie);
      const rowA = await rowOf(cookieA);
      const rowB = await rowOf(cookieB);
      expect([rowA.id, rowB.id]).toContain(original.replacedBy);
      expect(rowA.familyId).toBe(original.familyId);
      expect(rowB.familyId).toBe(original.familyId);
      expect(await ctx.prisma.refreshToken.count({ where: { familyId: original.familyId } })).toBe(
        3,
      );

      expect((await refresh(cookieA)).status).toBe(200);
      expect((await refresh(cookieB)).status).toBe(200);
    });

    it('segundo refresh durante a transação do primeiro não rotaciona o token duas vezes', async () => {
      const session = await login();

      const [a, b] = await whileRefreshInserting(session.cookie, () => refresh(session.cookie));

      expect(a.status).toBe(200);
      expect(b.status).toBe(200);
      const original = await rowOf(session.cookie);
      const rowA = await rowOf(rtFrom(a)!);
      const rowB = await rowOf(rtFrom(b)!);
      // A primeira transação fez a rotação; a segunda emitiu na tolerância.
      expect(original.replacedBy).toBe(rowA.id);
      expect(rowB.familyId).toBe(original.familyId);
      expect(await ctx.prisma.refreshToken.count({ where: { familyId: original.familyId } })).toBe(
        3,
      );
      expect((await refresh(rtFrom(a)!)).status).toBe(200);
      expect((await refresh(rtFrom(b)!)).status).toBe(200);
    });

    it('token expirado responde 401 e limpa o cookie', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      const session = await login();

      vi.setSystemTime(Date.now() + 30 * 24 * 60 * 60 * 1000 + 1_000);
      const res = await refresh(session.cookie);

      expect(res.status).toBe(401);
      expectClearedCookie(res);
    });

    it('token desconhecido ou ausente responde 401', async () => {
      await login();

      const unknown = await refresh('token-que-nao-existe');
      expect(unknown.status).toBe(401);
      expectClearedCookie(unknown);

      const missing = await refresh(undefined);
      expect(missing.status).toBe(401);
    });

    it('Origin de outro site responde 403 sem rotacionar o token', async () => {
      const session = await login();

      const res = await refresh(session.cookie, EVIL_ORIGIN);

      expect(res.status).toBe(403);
      expect(ApiErrorSchema.parse(res.body).error.code).toBe('FORBIDDEN');
      expect(rtFrom(res)).toBeUndefined();
      expect((await rowOf(session.cookie)).revokedAt).toBeNull();
    });

    it('sem Origin responde 403', async () => {
      const session = await login();

      const res = await refresh(session.cookie, null);

      expect(res.status).toBe(403);
      expect(ApiErrorSchema.parse(res.body).error.code).toBe('FORBIDDEN');
    });
  });

  describe('POST /auth/logout', () => {
    it('responde 204, limpa o cookie e um refresh com o mesmo cookie responde 401', async () => {
      const session = await login();

      const res = await logout(session.cookie);

      expect(res.status).toBe(204);
      expectClearedCookie(res);
      expect((await refresh(session.cookie)).status).toBe(401);
    });

    it('revoga a família inteira, inclusive tokens emitidos na tolerância', async () => {
      const session = await login();
      const first = await refresh(session.cookie);
      const reuse = await refresh(session.cookie);
      expect(reuse.status).toBe(200);

      expect((await logout(rtFrom(first)!)).status).toBe(204);

      expect((await refresh(rtFrom(reuse)!)).status).toBe(401);
      expect((await refresh(session.cookie)).status).toBe(401);
    });

    it('não mexe nas outras sessões do usuário', async () => {
      const a = await login();
      const b = await login();

      expect((await logout(a.cookie)).status).toBe(204);

      expect((await refresh(b.cookie)).status).toBe(200);
    });

    it('logout durante a transação de um refresh com o mesmo cookie não deixa a família viva', async () => {
      const session = await login();
      const { familyId } = await rowOf(session.cookie);

      const [renewed, out] = await whileRefreshInserting(session.cookie, () =>
        logout(session.cookie),
      );

      expect(out.status).toBe(204);
      expect(
        await ctx.prisma.refreshToken.count({ where: { familyId, revokedAt: null } }),
      ).toBe(0);
      const renewedCookie = renewed.status === 200 ? rtFrom(renewed) : undefined;
      if (renewedCookie) expect((await refresh(renewedCookie)).status).toBe(401);
    });

    it('sem cookie ou com cookie inválido responde 204 e limpa o cookie', async () => {
      const none = await logout(undefined);
      expect(none.status).toBe(204);
      expectClearedCookie(none);

      const invalid = await logout('token-que-nao-existe');
      expect(invalid.status).toBe(204);
      expectClearedCookie(invalid);
    });

    it('Origin de outro site ou ausente responde 403 e não revoga nada', async () => {
      const session = await login();

      expect((await logout(session.cookie, EVIL_ORIGIN)).status).toBe(403);
      expect((await logout(session.cookie, null)).status).toBe(403);

      expect((await rowOf(session.cookie)).revokedAt).toBeNull();
    });
  });

  describe('POST /auth/password', () => {
    it('senha atual errada responde 400 VALIDATION com fields.currentPassword (não 401)', async () => {
      const session = await login();

      const res = await changePassword(session.accessToken, {
        currentPassword: 'senha-errada',
        newPassword: NEW_PASSWORD,
      });

      expect(res.status).toBe(400);
      const body = ApiErrorSchema.parse(res.body);
      expect(body.error.code).toBe('VALIDATION');
      expect(body.error.fields?.currentPassword).toEqual(expect.any(String));
      const user = await ctx.prisma.user.findUniqueOrThrow({ where: { id: userId } });
      expect(user.passwordHash).toBe(passwordHash);
    });

    it('senha nova curta responde 400 VALIDATION com fields.newPassword', async () => {
      const session = await login();

      const res = await changePassword(session.accessToken, {
        currentPassword: PASSWORD,
        newPassword: '1234567',
      });

      expect(res.status).toBe(400);
      expect(ApiErrorSchema.parse(res.body).error.fields?.newPassword).toEqual(expect.any(String));
    });

    it('senha nova com 257 caracteres responde 400 VALIDATION', async () => {
      const session = await login();

      const res = await changePassword(session.accessToken, {
        currentPassword: PASSWORD,
        newPassword: 'a'.repeat(257),
      });

      expect(res.status).toBe(400);
      const body = ApiErrorSchema.parse(res.body);
      expect(body.error.code).toBe('VALIDATION');
      expect(body.error.fields?.newPassword).toEqual(expect.any(String));
    });

    it('troca de senha durante o refresh de outra sessão não deixa a outra família viva', async () => {
      const current = await login();
      const other = await login();
      const { familyId } = await rowOf(other.cookie);

      const [renewed, changed] = await whileRefreshInserting(other.cookie, () =>
        changePassword(current.accessToken, {
          currentPassword: PASSWORD,
          newPassword: NEW_PASSWORD,
        }),
      );

      expect(changed.status).toBe(204);
      expect(
        await ctx.prisma.refreshToken.count({ where: { familyId, revokedAt: null } }),
      ).toBe(0);
      const renewedCookie = renewed.status === 200 ? rtFrom(renewed) : undefined;
      if (renewedCookie) expect((await refresh(renewedCookie)).status).toBe(401);
    });

    it('5 senhas atuais erradas bloqueiam a 6ª, mesmo com a senha certa', async () => {
      const session = await login();

      for (let i = 0; i < 5; i++) {
        const wrong = await changePassword(session.accessToken, {
          currentPassword: 'senha-errada',
          newPassword: NEW_PASSWORD,
        });
        expect(wrong.status).toBe(400);
      }

      const blocked = await changePassword(session.accessToken, {
        currentPassword: PASSWORD,
        newPassword: NEW_PASSWORD,
      });
      expect(blocked.status).toBe(429);
      expect(ApiErrorSchema.parse(blocked.body).error.code).toBe('TOO_MANY_REQUESTS');
      const user = await ctx.prisma.user.findUniqueOrThrow({ where: { id: userId } });
      expect(user.passwordHash).toBe(passwordHash);
    });

    it('uma troca bem-sucedida zera o contador do e-mail', async () => {
      const session = await login();
      // IPs diferentes para que só o contador do e-mail importe.
      for (let i = 0; i < 4; i++) {
        expect(
          (
            await changePassword(
              session.accessToken,
              { currentPassword: 'senha-errada', newPassword: NEW_PASSWORD },
              `198.51.100.${i}`,
            )
          ).status,
        ).toBe(400);
      }
      expect(
        (
          await changePassword(
            session.accessToken,
            { currentPassword: PASSWORD, newPassword: NEW_PASSWORD },
            '198.51.100.20',
          )
        ).status,
      ).toBe(204);

      const again = await login(NEW_PASSWORD);
      for (let i = 0; i < 4; i++) {
        expect(
          (
            await changePassword(
              again.accessToken,
              { currentPassword: 'ainda-errada', newPassword: 'senha-seguinte-789' },
              `198.51.100.${i + 30}`,
            )
          ).status,
        ).toBe(400);
      }
      expect(
        (
          await changePassword(
            again.accessToken,
            { currentPassword: NEW_PASSWORD, newPassword: 'senha-seguinte-789' },
            '198.51.100.40',
          )
        ).status,
      ).toBe(204);
    });

    it('exige o token de acesso', async () => {
      const res = await changePassword(undefined, {
        currentPassword: PASSWORD,
        newPassword: NEW_PASSWORD,
      });

      expect(res.status).toBe(401);
    });

    it('sucesso responde 204, troca a senha e revoga só as outras famílias', async () => {
      const current = await login();
      const other = await login();

      const res = await changePassword(current.accessToken, {
        currentPassword: PASSWORD,
        newPassword: NEW_PASSWORD,
      });

      expect(res.status).toBe(204);
      expect((await refresh(other.cookie)).status).toBe(401);
      expect((await refresh(current.cookie)).status).toBe(200);

      const user = await ctx.prisma.user.findUniqueOrThrow({ where: { id: userId } });
      expect(user.passwordHash).not.toBe(passwordHash);
      expect(user.passwordHash.startsWith('$argon2id$')).toBe(true);

      const oldLogin = await ctx.http
        .post('/api/v1/auth/login')
        .send({ email: EMAIL, password: PASSWORD });
      expect(oldLogin.status).toBe(401);
      await login(NEW_PASSWORD);
    });
  });
});
