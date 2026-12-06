import { createHash } from 'node:crypto';
import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ApiErrorSchema, LoginResponseSchema, newId } from '@vega/domain';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { hashPassword } from '../src/auth/password.js';
import { LoginAttemptsService } from '../src/auth/login-attempts.service.js';
import { RefreshTokensRepository } from '../src/auth/refresh-tokens.repository.js';
import { env } from '../src/config/env.js';
import { createTestApp } from './support/app.js';
import { resetDb } from './support/db.js';

const EMAIL = 'ana@vega.test';
const PASSWORD = 'senha-correta-123';
const WRONG = 'senha-errada';
const INVALID_CREDENTIALS = 'E-mail ou senha incorretos';

const b64url = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');

describe('POST /api/v1/auth/login e guarda JWT', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>;
  let userId: string;
  let passwordHash: string;

  // TRUST_PROXY_HOPS=1: o IP do cliente vem do X-Forwarded-For.
  const login = (email: string, password: string, ip = '203.0.113.10') =>
    ctx.http.post('/api/v1/auth/login').set('x-forwarded-for', ip).send({ email, password });

  const accessToken = async () =>
    ((await login(EMAIL, PASSWORD)).body as { accessToken: string }).accessToken;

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

  describe('login', () => {
    it('responde 200 com accessToken, user e o cookie vega_rt', async () => {
      const res = await login(EMAIL, PASSWORD);

      expect(res.status).toBe(200);
      const body = LoginResponseSchema.parse(res.body);
      expect(body.user).toMatchObject({
        id: userId,
        email: EMAIL,
        name: 'Ana',
        latestWeight: null,
      });
      expect(JSON.stringify(res.body)).not.toContain('passwordHash');
      expect(JSON.stringify(res.body)).not.toContain(passwordHash);

      const cookies = res.headers['set-cookie'] as unknown as string[];
      const rt = cookies.find((c) => c.startsWith('vega_rt='));
      expect(rt).toBeDefined();
      expect(rt).toContain('HttpOnly');
      expect(rt).toContain('SameSite=Strict');
      expect(rt).toContain('Path=/api/v1/auth');
      expect(rt).toContain(`Max-Age=${30 * 24 * 60 * 60}`);
      expect(rt).not.toContain('Secure'); // COOKIE_SECURE=false nos testes
    });

    it('aceita o e-mail com espaços e maiúsculas', async () => {
      const res = await login(`  ${EMAIL.toUpperCase()} `, PASSWORD);

      expect(res.status).toBe(200);
    });

    it('grava só o hash do refresh token, numa família nova, válido por 30 dias', async () => {
      const res = await login(EMAIL, PASSWORD);
      const cookies = res.headers['set-cookie'] as unknown as string[];
      const raw = decodeURIComponent(
        cookies.find((c) => c.startsWith('vega_rt='))!.split(';')[0]!.slice('vega_rt='.length),
      );

      const rows = await ctx.prisma.refreshToken.findMany({ where: { userId } });
      expect(rows).toHaveLength(1);
      const row = rows[0]!;
      expect(row.tokenHash).not.toBe(raw);
      expect(row.tokenHash).toBe(createHash('sha256').update(raw).digest('hex'));
      expect(Buffer.from(raw, 'base64url')).toHaveLength(32);
      const days = (row.expiresAt.getTime() - row.createdAt.getTime()) / 86_400_000;
      expect(days).toBeCloseTo(30, 2);
      expect(row.revokedAt).toBeNull();
      const uuidV7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
      expect(row.id).toMatch(uuidV7);
      expect(row.familyId).toMatch(uuidV7);

      const payload = ctx.app.get(JwtService).decode<{ sub: string; fam: string }>(
        (res.body as { accessToken: string }).accessToken,
      );
      expect(payload).toMatchObject({ sub: userId, fam: row.familyId });
    });

    it('senha errada responde 401 com a mensagem genérica e sem cookie', async () => {
      const res = await login(EMAIL, WRONG);

      expect(res.status).toBe(401);
      expect(res.body).toEqual({
        error: { code: 'UNAUTHORIZED', message: INVALID_CREDENTIALS },
      });
      expect(res.headers['set-cookie']).toBeUndefined();
    });

    it('e-mail inexistente responde 401 com a mesma mensagem', async () => {
      const res = await login('ninguem@vega.test', PASSWORD);

      expect(res.status).toBe(401);
      expect(res.body).toEqual({
        error: { code: 'UNAUTHORIZED', message: INVALID_CREDENTIALS },
      });
    });

    it('corpo inválido responde 400 com fields.email', async () => {
      const res = await ctx.http
        .post('/api/v1/auth/login')
        .send({ email: 'nao-e-email', password: PASSWORD });

      expect(res.status).toBe(400);
      const body = ApiErrorSchema.parse(res.body);
      expect(body.error.code).toBe('VALIDATION');
      expect(body.error.fields?.email).toEqual(expect.any(String));
    });
  });

  describe('limite de tentativas', () => {
    it('5 falhas para o mesmo e-mail bloqueiam a 6ª, mesmo com a senha certa', async () => {
      // IPs diferentes para que só o contador do e-mail importe.
      for (let i = 0; i < 5; i++) {
        expect((await login(EMAIL, WRONG, `198.51.100.${i}`)).status).toBe(401);
      }

      const res = await login(EMAIL, PASSWORD, '198.51.100.99');

      expect(res.status).toBe(429);
      expect(ApiErrorSchema.parse(res.body).error.code).toBe('TOO_MANY_REQUESTS');
      expect(res.headers['set-cookie']).toBeUndefined();
    });

    it('5 falhas do mesmo IP com e-mails diferentes bloqueiam a 6ª (outro e-mail)', async () => {
      for (let i = 0; i < 5; i++) {
        expect((await login(`outro${i}@vega.test`, WRONG, '192.0.2.7')).status).toBe(401);
      }

      const res = await login('mais-um@vega.test', PASSWORD, '192.0.2.7');
      expect(res.status).toBe(429);
      // Outro IP com o e-mail certo continua entrando.
      expect((await login(EMAIL, PASSWORD, '192.0.2.8')).status).toBe(200);
    });

    it('um login bem-sucedido zera o contador do e-mail', async () => {
      // IPs diferentes para que só o contador do e-mail importe.
      for (let i = 0; i < 4; i++) await login(EMAIL, WRONG, '198.51.100.1');
      expect((await login(EMAIL, PASSWORD, '198.51.100.2')).status).toBe(200);

      // Sem o reset, seriam 8 falhas no e-mail e a próxima tentativa daria 429.
      for (let i = 0; i < 4; i++) await login(EMAIL, WRONG, '198.51.100.3');
      expect((await login(EMAIL, PASSWORD, '198.51.100.4')).status).toBe(200);
    });

    it('10 logins errados simultâneos: no máximo 5 respondem 401, o resto 429', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      const responses = await Promise.all(
        Array.from({ length: 10 }, () => login(EMAIL, WRONG)),
      );
      const statuses = responses.map((r) => r.status);

      expect(statuses.filter((s) => s === 401)).toHaveLength(5);
      expect(statuses.filter((s) => s === 429)).toHaveLength(5);

      vi.setSystemTime(Date.now() + 15 * 60_000 + 1_000);
      expect((await login(EMAIL, PASSWORD)).status).toBe(200);
    });

    it('um login bem-sucedido não conta como falha no contador do IP', async () => {
      const ip = '192.0.2.50';
      for (let i = 0; i < 4; i++) await login(`x${i}@vega.test`, WRONG, ip);
      expect((await login(EMAIL, PASSWORD, ip)).status).toBe(200);

      // 4 falhas + o sucesso não reservado: a 5ª falha ainda é avaliada (401); a 6ª bloqueia.
      expect((await login('y@vega.test', WRONG, ip)).status).toBe(401);
      expect((await login('z@vega.test', WRONG, ip)).status).toBe(429);
    });

    it('5 erros de banco não bloqueiam o login seguinte com a senha certa', async () => {
      vi.spyOn(ctx.prisma.user, 'findUnique').mockRejectedValue(new Error('banco fora'));

      for (let i = 0; i < 5; i++) {
        expect((await login(EMAIL, PASSWORD)).status).toBe(500);
      }

      vi.restoreAllMocks();
      expect((await login(EMAIL, PASSWORD)).status).toBe(200);
    });

    it('o bloqueio do e-mail cai quando a falha mais antiga sai da janela de 15 min', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      for (let i = 0; i < 5; i++) await login(EMAIL, WRONG);
      expect((await login(EMAIL, PASSWORD)).status).toBe(429);

      vi.setSystemTime(Date.now() + 15 * 60_000 + 1_000);

      expect((await login(EMAIL, PASSWORD)).status).toBe(200);
    });
  });

  describe('LoginAttemptsService', () => {
    it('reset(email) zera só o contador do e-mail, não o do IP', () => {
      const attempts = new LoginAttemptsService();
      for (let i = 0; i < 4; i++) attempts.registerFailure(EMAIL, '1.1.1.1');
      attempts.reset(EMAIL);
      attempts.registerFailure(EMAIL, '1.1.1.1');

      expect(attempts.isBlocked(EMAIL, '2.2.2.2')).toBe(false);
      expect(attempts.isBlocked('outro@vega.test', '1.1.1.1')).toBe(true);
    });

    it('release tira só a reserva daquele instante, nos dois contadores', () => {
      const attempts = new LoginAttemptsService();
      const first = attempts.registerFailure(EMAIL, '1.1.1.1');
      attempts.registerFailure(EMAIL, '1.1.1.1');
      attempts.release(EMAIL, '1.1.1.1', first);

      expect(attempts.isBlocked(EMAIL, '2.2.2.2')).toBe(false);
      expect(attempts.isBlocked('outro@vega.test', '1.1.1.1')).toBe(false);
      attempts.registerFailure(EMAIL, '1.1.1.1');
      attempts.registerFailure(EMAIL, '1.1.1.1');
      attempts.registerFailure(EMAIL, '1.1.1.1');
      attempts.registerFailure(EMAIL, '9.9.9.9');
      expect(attempts.isBlocked(EMAIL, '9.9.9.9')).toBe(true);
    });

    it('não emite sessão se a senha mudou antes de gravar o token', async () => {
      const repo = ctx.app.get(RefreshTokensRepository);
      const lock = repo.lockUser.bind(repo);
      vi.spyOn(repo, 'lockUser').mockImplementationOnce(async (id, db) => {
        await lock(id, db);
        await db.user.update({
          where: { id },
          data: { passwordHash: await hashPassword('senha-trocada-no-meio') },
        });
      });

      const res = await login(EMAIL, PASSWORD);

      expect(res.status).toBe(401);
      expect(await ctx.prisma.refreshToken.count()).toBe(0);
    });

    it('normaliza o e-mail', () => {
      const attempts = new LoginAttemptsService();
      for (let i = 0; i < 5; i++) {
        attempts.registerFailure(` ${EMAIL.toUpperCase()}`, `10.0.0.${i}`);
      }

      expect(attempts.isBlocked(EMAIL, '9.9.9.9')).toBe(true);
    });
  });

  describe('GET /__test/protected', () => {
    it('sem token responde 401', async () => {
      const res = await ctx.http.get('/api/v1/__test/protected');

      expect(res.status).toBe(401);
      expect(ApiErrorSchema.parse(res.body).error.code).toBe('UNAUTHORIZED');
    });

    it('com token assinado por outro segredo responde 401', async () => {
      const forged = new JwtService().sign(
        { sub: userId, fam: newId() },
        { secret: 'outro-segredo-com-pelo-menos-32-caracteres!!', algorithm: 'HS256' },
      );

      const res = await ctx.http.get('/api/v1/__test/protected').auth(forged, { type: 'bearer' });

      expect(res.status).toBe(401);
    });

    it('com alg none responde 401', async () => {
      const now = Math.floor(Date.now() / 1000);
      const unsigned = `${b64url({ alg: 'none', typ: 'JWT' })}.${b64url({
        sub: userId,
        fam: newId(),
        iat: now,
        exp: now + 900,
      })}.`;

      const res = await ctx.http.get('/api/v1/__test/protected').auth(unsigned, { type: 'bearer' });

      expect(res.status).toBe(401);
    });

    it('com token HS512 do mesmo segredo responde 401', async () => {
      const token = new JwtService().sign(
        { sub: userId, fam: newId() },
        { secret: env.JWT_SECRET, algorithm: 'HS512' },
      );

      const res = await ctx.http.get('/api/v1/__test/protected').auth(token, { type: 'bearer' });

      expect(res.status).toBe(401);
    });

    it('com token válido responde 200 e o @CurrentUser recebe o userId', async () => {
      const res = await ctx.http
        .get('/api/v1/__test/protected')
        .auth(await accessToken(), { type: 'bearer' });

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ userId });
    });

    it('com token vencido (16 min depois) responde 401', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      const token = await accessToken();

      vi.setSystemTime(Date.now() + 16 * 60_000);
      const res = await ctx.http.get('/api/v1/__test/protected').auth(token, { type: 'bearer' });

      expect(res.status).toBe(401);
    });
  });

  describe('formato de erro', () => {
    it('erro inesperado em produção: 500 Erro interno, sem detalhe no corpo', async () => {
      const logged = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      const previous = env.NODE_ENV;
      (env as { NODE_ENV: string }).NODE_ENV = 'production';
      try {
        const res = await ctx.http.get('/api/v1/__test/boom').auth(await accessToken(), {
          type: 'bearer',
        });

        expect(res.status).toBe(500);
        expect(res.body).toEqual({ error: { code: 'INTERNAL', message: 'Erro interno' } });
        expect(res.text).not.toContain('segredo interno');
        expect(res.text).not.toContain('10.0.0.5');
        expect(JSON.stringify(logged.mock.calls)).toContain('segredo interno');
      } finally {
        (env as { NODE_ENV: string }).NODE_ENV = previous;
      }
    });

    it('rota inexistente responde 404 NOT_FOUND', async () => {
      const res = await ctx.http.get('/api/v1/nao-existe');

      expect(res.status).toBe(404);
      expect(ApiErrorSchema.parse(res.body).error.code).toBe('NOT_FOUND');
    });

    it('JSON malformado responde 400 VALIDATION sem logar stack', async () => {
      const logged = vi.spyOn(Logger.prototype, 'error');

      const res = await ctx.http
        .post('/api/v1/auth/login')
        .set('content-type', 'application/json')
        .send('{"email": ');

      expect(res.status).toBe(400);
      expect(ApiErrorSchema.parse(res.body).error.code).toBe('VALIDATION');
      expect(logged).not.toHaveBeenCalled();
    });

    it('corpo acima de 100 KB responde 413 no formato de erro sem logar stack', async () => {
      const logged = vi.spyOn(Logger.prototype, 'error');

      const res = await ctx.http
        .post('/api/v1/auth/login')
        .set('content-type', 'application/json')
        .send(JSON.stringify({ email: EMAIL, password: 'x'.repeat(150 * 1024) }));

      expect(res.status).toBe(413);
      expect(ApiErrorSchema.parse(res.body).error.code).toBe('VALIDATION');
      expect(logged).not.toHaveBeenCalled();
    });
  });
});
