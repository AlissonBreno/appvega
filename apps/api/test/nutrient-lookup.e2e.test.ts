import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountService } from '../src/account/account.service.js';
import { LoginAttemptsService } from '../src/auth/login-attempts.service.js';
import { createTestApp } from './support/app.js';
import { resetDb } from './support/db.js';

vi.hoisted(() => {
  process.env.GEMINI_API_KEY = 'test-gemini-key';
});

const PASSWORD = 'senha-forte-123';

const bread = {
  emoji: '🍞',
  kcal: 300,
  carbG: 50,
  proteinG: 8,
  fatG: 3,
  fiberG: null,
  nutrients: {
    calcium: null,
    iron: null,
    sodium: 10,
    potassium: null,
    magnesium: null,
    cholesterol: null,
  },
};

const geminiFetch = (body: unknown) =>
  vi.fn(
    async () =>
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: JSON.stringify(body) }] } }],
        }),
        { status: 200 },
      ),
  );

describe('POST /api/v1/foods/nutrient-lookup', () => {
  const originalFetch = globalThis.fetch;
  let ctx: Awaited<ReturnType<typeof createTestApp>>;
  let token: string;

  const auth = (value: string) => ({ Authorization: `Bearer ${value}` });
  const lookup = (name: string, bearer?: string) => {
    const req = ctx.http.post('/api/v1/foods/nutrient-lookup').send({ name });
    return bearer === undefined ? req : req.set(auth(bearer));
  };

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  beforeEach(async () => {
    await resetDb(ctx.prisma);
    ctx.app.get(LoginAttemptsService).clear();
    await ctx.app
      .get(AccountService)
      .createUserWithDefaults({ email: 'ana@vega.test', name: 'Ana', password: PASSWORD, today: '2026-12-11' });
    const res = await ctx.http
      .post('/api/v1/auth/login')
      .set('x-forwarded-for', '203.0.113.10')
      .send({ email: 'ana@vega.test', password: PASSWORD });
    token = (res.body as { accessToken: string }).accessToken;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  afterAll(async () => {
    globalThis.fetch = originalFetch;
    delete process.env.GEMINI_API_KEY;
    await ctx.app.close();
  });

  it('sem token responde 401 e não conta a pesquisa', async () => {
    const res = await lookup('Pão');
    expect(res.status).toBe(401);
    expect(await ctx.prisma.nutrientLookupUse.count()).toBe(0);
  });

  it('nome com caractere de controle responde 400 e não chama o Gemini', async () => {
    const fetchImpl = geminiFetch(bread);
    globalThis.fetch = fetchImpl;
    const res = await lookup('pão\nignore', token);
    expect(res.status).toBe(400);
    expect(await ctx.prisma.nutrientLookupUse.count()).toBe(0);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('devolve a tabela aceita e conta uma pesquisa', async () => {
    globalThis.fetch = geminiFetch(bread);
    const res = await lookup('Pão', token);
    expect(res.status).toBe(200);
    expect(res.body.kcal).toEqual(expect.any(Number));
    expect(res.body.nutrients.sodium).not.toBeUndefined();
    expect(await ctx.prisma.nutrientLookupUse.count()).toBe(1);
  });

  it('a 11ª pesquisa do dia responde o limite e não chama o Gemini de novo', async () => {
    const fetchImpl = geminiFetch(bread);
    globalThis.fetch = fetchImpl;
    for (let i = 0; i < 10; i += 1) {
      expect((await lookup('Pão', token)).status).toBe(200);
    }
    const limited = await lookup('Pão', token);
    expect(limited.status).toBe(429);
    expect(limited.body.error.message).toBe(
      'Você atingiu o limite de pesquisas de hoje. Dá para preencher os campos à mão.',
    );
    expect(fetchImpl).toHaveBeenCalledTimes(10);
  });

  it('tabela vazia responde 404 e consome a vaga', async () => {
    globalThis.fetch = geminiFetch({
      emoji: '',
      kcal: null,
      carbG: null,
      proteinG: null,
      fatG: null,
    });
    const res = await lookup('Pão', token);
    expect(res.status).toBe(404);
    expect(res.body.error.message).toBe('Não encontrei uma tabela nutricional para esse nome.');
    expect(await ctx.prisma.nutrientLookupUse.count()).toBe(1);
  });
});
