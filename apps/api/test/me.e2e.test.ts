import {
  DEFAULT_GOALS,
  type Goals,
  GoalsSchema,
  MeSchema,
  WeightSchema,
  newId,
} from '@vega/domain';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountService } from '../src/account/account.service.js';
import { LoginAttemptsService } from '../src/auth/login-attempts.service.js';
import { createTestApp } from './support/app.js';
import { resetDb } from './support/db.js';

const PASSWORD = 'senha-forte-123';
const NOW = '2026-11-30T12:00:00.000Z';
const day = (s: string) => new Date(`${s}T00:00:00.000Z`);

describe('/api/v1/me', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>;
  let tokenA: string;
  let tokenB: string;
  let idA: string;

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const get = (url: string, token = tokenA) => ctx.http.get(url).set(auth(token));
  const send = (method: 'patch' | 'put' | 'post', url: string, body: object, token = tokenA) =>
    ctx.http[method](url).set(auth(token)).send(body);

  const createAndLogin = async (email: string) => {
    const me = await ctx.app
      .get(AccountService)
      .createUserWithDefaults({ email, name: 'Ana', password: PASSWORD, today: '2026-11-30' });
    const res = await ctx.http
      .post('/api/v1/auth/login')
      .set('x-forwarded-for', '203.0.113.10')
      .send({ email, password: PASSWORD });
    return { id: me.id, token: (res.body as { accessToken: string }).accessToken };
  };

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  beforeEach(async () => {
    await resetDb(ctx.prisma);
    ctx.app.get(LoginAttemptsService).clear();
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(NOW) });
    const a = await createAndLogin('a@vega.test');
    const b = await createAndLogin('b@vega.test');
    ({ id: idA, token: tokenA } = a);
    tokenB = b.token;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  it('exige autenticação', async () => {
    expect((await ctx.http.get('/api/v1/me')).status).toBe(401);
    expect((await ctx.http.get('/api/v1/me/goals?date=2026-11-30')).status).toBe(401);
  });

  describe('perfil e tema', () => {
    it('PATCH /me {theme} e GET /me devolvem o tema', async () => {
      const patch = await send('patch', '/api/v1/me', { theme: 'dark' });
      expect(patch.status).toBe(200);
      expect(MeSchema.parse(patch.body).theme).toBe('dark');

      const res = await get('/api/v1/me');
      expect(res.status).toBe(200);
      expect(MeSchema.parse(res.body)).toMatchObject({ id: idA, theme: 'dark', latestWeight: null });
    });

    it('atualiza campos do perfil e aceita limpar com null', async () => {
      const res = await send('patch', '/api/v1/me', {
        name: 'Ana Maria',
        sex: 'female',
        birthDate: '1990-05-17',
        heightCm: 165,
        activityLevel: 'moderate',
      });
      expect(MeSchema.parse(res.body)).toMatchObject({
        name: 'Ana Maria',
        sex: 'female',
        birthDate: '1990-05-17',
        heightCm: 165,
        activityLevel: 'moderate',
      });
      const cleared = await send('patch', '/api/v1/me', { sex: null, birthDate: null });
      expect(MeSchema.parse(cleared.body)).toMatchObject({ sex: null, birthDate: null, heightCm: 165 });
    });

    it('PATCH {} é no-op e devolve o perfil atual', async () => {
      const res = await send('patch', '/api/v1/me', {});
      expect(res.status).toBe(200);
      expect(MeSchema.parse(res.body)).toMatchObject({ id: idA, name: 'Ana', theme: 'system' });
    });

    it('PATCH inválido dá 400 e não altera o usuário de outro', async () => {
      expect((await send('patch', '/api/v1/me', { theme: 'azul' })).status).toBe(400);
      await send('patch', '/api/v1/me', { theme: 'dark' });
      expect(MeSchema.parse((await get('/api/v1/me', tokenB)).body).theme).toBe('system');
    });
  });

  describe('peso', () => {
    it('dois PUT na mesma data deixam um registro com o último valor', async () => {
      const first = await send('put', '/api/v1/me/weights/2026-11-29', { weightKg: 80.5 });
      expect(first.status).toBe(200);
      expect(WeightSchema.parse(first.body)).toEqual({ date: '2026-11-29', weightKg: 80.5 });
      await send('put', '/api/v1/me/weights/2026-11-29', { weightKg: 79.25 });

      const list = await get('/api/v1/me/weights');
      expect(list.body).toEqual([{ date: '2026-11-29', weightKg: 79.25 }]);
      expect(await ctx.prisma.weight.count({ where: { userId: idA } })).toBe(1);
    });

    it('GET /me traz o latestWeight (a data mais recente)', async () => {
      await send('put', '/api/v1/me/weights/2026-11-20', { weightKg: 82 });
      await send('put', '/api/v1/me/weights/2026-11-28', { weightKg: 81 });
      await send('put', '/api/v1/me/weights/2026-11-25', { weightKg: 90 });

      const me = MeSchema.parse((await get('/api/v1/me')).body);
      expect(me.latestWeight).toEqual({ date: '2026-11-28', weightKg: 81 });
    });

    it('GET /me/weights filtra por from/to (inclusivos) em ordem crescente', async () => {
      for (const [d, kg] of [['2026-11-01', 80], ['2026-11-10', 81], ['2026-11-20', 82]] as const) {
        await send('put', `/api/v1/me/weights/${d}`, { weightKg: kg });
      }
      const res = await get('/api/v1/me/weights?from=2026-11-10&to=2026-11-20');
      expect(res.body).toEqual([
        { date: '2026-11-10', weightKg: 81 },
        { date: '2026-11-20', weightKg: 82 },
      ]);
      expect((await get('/api/v1/me/weights')).body).toHaveLength(3);
      expect((await get('/api/v1/me/weights?from=ontem')).status).toBe(400);
    });

    it('recusa peso mais de um dia à frente do relógio UTC', async () => {
      expect((await send('put', '/api/v1/me/weights/2026-12-01', { weightKg: 80 })).status).toBe(
        200,
      );
      const future = await send('put', '/api/v1/me/weights/2026-12-02', { weightKg: 80 });
      expect(future.status).toBe(422);
      expect(await ctx.prisma.weight.count({ where: { userId: idA, date: day('2026-12-02') } })).toBe(
        0,
      );
    });

    it('valida data e faixa do peso', async () => {
      expect((await send('put', '/api/v1/me/weights/2026-02-31', { weightKg: 80 })).status).toBe(400);
      expect((await send('put', '/api/v1/me/weights/2026-11-29', { weightKg: 20 })).status).toBe(400);
      expect((await send('put', '/api/v1/me/weights/2026-11-29', { weightKg: 401 })).status).toBe(400);
    });
  });

  describe('metas com vigência', () => {
    const seed = async (userId: string) => {
      await ctx.prisma.goal.deleteMany({ where: { userId } });
      for (const [d, kcal] of [['2026-11-01', 2000], ['2026-11-20', 1800]] as const) {
        await ctx.prisma.goal.create({
          data: {
            id: newId(),
            userId,
            effectiveFrom: day(d),
            kcal,
            carbG: 200.5,
            proteinG: 120,
            fatG: 60,
            source: 'manual',
          },
        });
      }
    };
    const goalsAt = async (date: string, token = tokenA) => {
      const res = await get(`/api/v1/me/goals?date=${date}`, token);
      expect(res.status).toBe(200);
      return GoalsSchema.parse(res.body);
    };

    it('devolve a meta vigente na data', async () => {
      await seed(idA);
      expect((await goalsAt('2026-11-19')).kcal).toBe(2000);
      expect(await goalsAt('2026-11-20')).toEqual({
        effectiveFrom: '2026-11-20',
        kcal: 1800,
        carbG: 200.5,
        proteinG: 120,
        fatG: 60,
        source: 'manual',
      });
      expect((await goalsAt('2026-12-15')).kcal).toBe(1800);
    });

    it('antes da primeira meta usa a mais antiga', async () => {
      await seed(idA);
      expect((await goalsAt('2026-10-01')).effectiveFrom).toBe('2026-11-01');
    });

    it('date é obrigatório e válido', async () => {
      expect((await get('/api/v1/me/goals')).status).toBe(400);
      expect((await get('/api/v1/me/goals?date=2026-13-01')).status).toBe(400);
    });

    it('POST /me/goals com effectiveFrom 10 dias atrás dá 422', async () => {
      const res = await send('post', '/api/v1/me/goals', {
        effectiveFrom: '2026-11-20',
        kcal: 1500,
        carbG: 150,
        proteinG: 100,
        fatG: 50,
      });
      expect(res.status).toBe(422);
      expect(res.body).toMatchObject({ error: { code: 'UNPROCESSABLE' } });
    });

    it('aceita de ontem a amanhã (data UTC do servidor) e rejeita fora', async () => {
      const body = { kcal: 1500, carbG: 150, proteinG: 100, fatG: 50 };
      for (const d of ['2026-11-29', '2026-11-30', '2026-12-01']) {
        const res = await send('post', '/api/v1/me/goals', { effectiveFrom: d, ...body });
        expect(res.status).toBe(201);
        expect(GoalsSchema.parse(res.body)).toEqual({ effectiveFrom: d, ...body, source: 'manual' });
      }
      for (const d of ['2026-11-28', '2026-12-02']) {
        expect((await send('post', '/api/v1/me/goals', { effectiveFrom: d, ...body })).status).toBe(422);
      }
    });

    it('POST faz upsert por (usuário, effectiveFrom)', async () => {
      const base = { effectiveFrom: '2026-11-30', carbG: 150, proteinG: 100, fatG: 50 };
      await send('post', '/api/v1/me/goals', { ...base, kcal: 1500 });
      await send('post', '/api/v1/me/goals', { ...base, kcal: 1700 });

      expect(await ctx.prisma.goal.count({ where: { userId: idA, effectiveFrom: day('2026-11-30') } })).toBe(1);
      expect((await goalsAt('2026-11-30')).kcal).toBe(1700);
    });

    it('nova meta passa a valer só a partir da data', async () => {
      await send('post', '/api/v1/me/goals', {
        effectiveFrom: '2026-12-01',
        kcal: 1600,
        carbG: 150,
        proteinG: 100,
        fatG: 50,
      });
      expect((await goalsAt('2026-11-30')).kcal).toBe(DEFAULT_GOALS.kcal);
      expect((await goalsAt('2026-12-01')).kcal).toBe(1600);
    });
  });

  describe('limites e precisão', () => {
    const goal = { effectiveFrom: '2026-11-30', kcal: 2200, carbG: 150, proteinG: 100, fatG: 50 };

    it.each([
      ['kcal 20001', { kcal: 20001 }],
      ['kcal 2200.6', { kcal: 2200.6 }],
      ['carbG 5001', { carbG: 5001 }],
      ['proteinG 5001', { proteinG: 5001 }],
      ['fatG 5001', { fatG: 5001 }],
    ])('POST /me/goals com %s dá 400', async (_name, patch) => {
      const res = await send('post', '/api/v1/me/goals', { ...goal, ...patch });
      expect(res.status).toBe(400);
      expect(res.body).toMatchObject({ error: { code: 'VALIDATION' } });
    });

    it('aceita os limites máximos de meta', async () => {
      const res = await send('post', '/api/v1/me/goals', {
        ...goal,
        kcal: 20000,
        carbG: 5000,
        proteinG: 5000,
        fatG: 5000,
      });
      expect(res.status).toBe(201);
    });

    it.each([301, 170.5, 0])('PATCH /me com heightCm %s dá 400', async (heightCm) => {
      expect((await send('patch', '/api/v1/me', { heightCm })).status).toBe(400);
    });

    it('PATCH /me aceita heightCm 300', async () => {
      const res = await send('patch', '/api/v1/me', { heightCm: 300 });
      expect(MeSchema.parse(res.body).heightCm).toBe(300);
    });

    it('PUT peso 80.555 arredonda para 2 casas e devolve o valor gravado', async () => {
      const put = await send('put', '/api/v1/me/weights/2026-11-29', { weightKg: 80.555 });
      expect(put.body).toEqual({ date: '2026-11-29', weightKg: 80.56 });
      expect((await get('/api/v1/me/weights')).body).toEqual([{ date: '2026-11-29', weightKg: 80.56 }]);
      expect(MeSchema.parse((await get('/api/v1/me')).body).latestWeight?.weightKg).toBe(80.56);
    });

    it('macros da meta são arredondados para 1 casa (150.55 -> 150.6) e devolvidos assim', async () => {
      const post = await send('post', '/api/v1/me/goals', { ...goal, carbG: 150.55, proteinG: 99.94 });
      expect(post.body).toMatchObject({ carbG: 150.6, proteinG: 99.9 });
      const got = (await get('/api/v1/me/goals?date=2026-11-30')).body as Goals;
      expect(got).toMatchObject({ carbG: 150.6, proteinG: 99.9 });
    });
  });

  describe('isolamento entre usuários', () => {
    it('B nunca recebe a meta nem o peso de A', async () => {
      await send('put', '/api/v1/me/weights/2026-11-29', { weightKg: 99 });
      await send('post', '/api/v1/me/goals', {
        effectiveFrom: '2026-11-30',
        kcal: 3333,
        carbG: 1,
        proteinG: 2,
        fatG: 3,
      });

      expect(MeSchema.parse((await get('/api/v1/me', tokenB)).body).latestWeight).toBeNull();
      expect((await get('/api/v1/me/weights', tokenB)).body).toEqual([]);
      const goals = (await get('/api/v1/me/goals?date=2026-11-30', tokenB)).body as Goals;
      expect(goals.kcal).not.toBe(3333);
      const a = (await get('/api/v1/me/goals?date=2026-11-30', tokenA)).body as Goals;
      expect(a.kcal).toBe(3333);
    });
  });
});
