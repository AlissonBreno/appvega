import { resolve } from 'node:path';
import {
  type BatchResponse,
  BatchResponseSchema,
  type Day,
  DayMarksSchema,
  DaySchema,
  type Entry,
  EntrySchema,
  type Meal,
  newId,
  scalePer100,
  sumMacros,
} from '@vega/domain';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountService } from '../src/account/account.service.js';
import { LoginAttemptsService } from '../src/auth/login-attempts.service.js';
import { EntriesRepository } from '../src/diary/entries.repository.js';
import { seedTaco } from '../src/catalog/taco/seed.js';
import { createTestApp } from './support/app.js';
import { resetDb } from './support/db.js';

const PASSWORD = 'senha-forte-123';
const fixtures = resolve(__dirname, 'fixtures/taco-mini');
const NOW = '2026-12-01T02:30:00.000Z';
const ARROZ = 'Arroz, integral, cozido';
const BANANA = 'Banana, prata, crua';
const NUMERIC_KEYS = new Set(['kcal', 'goalKcal', 'carbG', 'proteinG', 'fatG', 'grams', 'position']);

/** Toda chave numérica do contrato precisa vir como `number` no JSON, nunca como texto. */
const expectNumbers = (value: unknown, path = '$'): void => {
  if (Array.isArray(value)) {
    value.forEach((v, i) => expectNumbers(v, `${path}[${i}]`));
    return;
  }
  if (value === null || typeof value !== 'object') return;
  for (const [k, v] of Object.entries(value)) {
    if (NUMERIC_KEYS.has(k)) expect(typeof v, `${path}.${k}`).toBe('number');
    else expectNumbers(v, `${path}.${k}`);
  }
};

describe('/api/v1/days e /api/v1/entries', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>;
  let tokenA: string;
  let tokenB: string;
  let idA: string;
  let arroz: string;
  let banana: string;

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const getDay = async (date: string, token = tokenA) => {
    const res = await ctx.http.get(`/api/v1/days/${date}`).set(auth(token));
    expect(res.status).toBe(200);
    expectNumbers(res.body);
    return DaySchema.parse(res.body);
  };
  const meals = async (token = tokenA) =>
    (await ctx.http.get('/api/v1/meals').set(auth(token))).body as Meal[];
  const postBatch = (
    date: string,
    body: { id: string; mealId: string; items: { foodId: string; grams: number }[] },
    token = tokenA,
  ) => ctx.http.post(`/api/v1/days/${date}/batches`).set(auth(token)).send(body);
  const counts = async () => ({
    batches: await ctx.prisma.batch.count(),
    entries: await ctx.prisma.entry.count(),
  });
  const tacoId = async (name: string) =>
    (await ctx.prisma.food.findFirstOrThrow({ where: { source: 'taco', name } })).id;
  const firstMeal = async (token = tokenA) => (await meals(token))[0]!;

  const cleanTaco = async () => {
    await ctx.prisma.$executeRawUnsafe('TRUNCATE TABLE entries, batches, favorites');
    await ctx.prisma.$executeRawUnsafe("DELETE FROM foods WHERE source = 'taco'");
  };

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
    await cleanTaco();
    await seedTaco(ctx.prisma, fixtures);
    arroz = await tacoId(ARROZ);
    banana = await tacoId(BANANA);
  });

  beforeEach(async () => {
    await resetDb(ctx.prisma);
    ctx.app.get(LoginAttemptsService).clear();
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(NOW) });
    const a = await createAndLogin('a@vega.test');
    ({ id: idA, token: tokenA } = a);
    tokenB = (await createAndLogin('b@vega.test')).token;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  afterAll(async () => {
    await resetDb(ctx.prisma);
    await cleanTaco();
    await ctx.app.close();
  });

  it('exige autenticação', async () => {
    expect((await ctx.http.get('/api/v1/days/marks?from=2026-11-01&to=2026-11-30')).status).toBe(
      401,
    );
    expect((await ctx.http.get('/api/v1/days/2026-11-30')).status).toBe(401);
    expect((await ctx.http.post('/api/v1/days/2026-11-30/batches').send({})).status).toBe(401);
    expect((await ctx.http.patch(`/api/v1/entries/${newId()}`).send({ grams: 1 })).status).toBe(
      401,
    );
    expect((await ctx.http.delete(`/api/v1/entries/${newId()}`)).status).toBe(401);
  });

  it('data inválida: 400', async () => {
    expect((await ctx.http.get('/api/v1/days/2026-02-31').set(auth(tokenA))).status).toBe(400);
    const meal = await firstMeal();
    const res = await postBatch('30-11-2026', {
      id: newId(),
      mealId: meal.id,
      items: [{ foodId: arroz, grams: 100 }],
    });
    expect(res.status).toBe(400);
  });

  it('dia vazio: refeições ativas em ordem, sem registros, totais zerados e metas do dia', async () => {
    const day = await getDay('2026-11-30');
    expect(day.date).toBe('2026-11-30');
    expect(day.meals.map((m) => m.position)).toEqual([0, 1, 2, 3]);
    expect(day.meals.every((m) => m.entries.length === 0 && !m.archived)).toBe(true);
    expect(day.totals).toEqual({ kcal: 0, carbG: 0, proteinG: 0, fatG: 0 });
    expect(day.goals.effectiveFrom).toBe('2026-11-30');
  });

  describe('lote', () => {
    it('dois itens (o mesmo alimento duas vezes): 201, 2 registros, totais = sumMacros, só números', async () => {
      const meal = await firstMeal();
      const id = newId();
      const res = await postBatch('2026-11-30', {
        id,
        mealId: meal.id,
        items: [
          { foodId: arroz, grams: 150 },
          { foodId: arroz, grams: 55.5 },
        ],
      });
      expect(res.status).toBe(201);
      expectNumbers(res.body);
      const body = BatchResponseSchema.parse(res.body);
      expect(body.batchId).toBe(id);
      expect(body.entries).toHaveLength(2);

      const per100 = { kcal: 124, carbG: 25.8, proteinG: 2.6, fatG: 1 };
      expect(body.entries[0]).toEqual({
        id: expect.any(String),
        mealId: meal.id,
        foodId: arroz,
        foodName: ARROZ,
        foodEmoji: '🍚',
        grams: 150,
        per100,
        ...scalePer100(per100, 150),
      });
      expect(body.entries[1]).toMatchObject({ grams: 55.5, ...scalePer100(per100, 55.5) });

      const day = await getDay('2026-11-30');
      const dayMeal = day.meals.find((m) => m.id === meal.id)!;
      expect(dayMeal.entries).toEqual(body.entries);
      expect(day.totals).toEqual(sumMacros(body.entries));
      expect(await counts()).toEqual({ batches: 1, entries: 2 });
    });

    it('reenvio do mesmo lote: 200 com os mesmos registros, sem duplicar', async () => {
      const meal = await firstMeal();
      const batch = {
        id: newId(),
        mealId: meal.id,
        items: [
          { foodId: arroz, grams: 100 },
          { foodId: banana, grams: 80 },
        ],
      };
      const first = await postBatch('2026-11-30', batch);
      expect(first.status).toBe(201);
      const again = await postBatch('2026-11-30', batch);
      expect(again.status).toBe(200);
      expect(again.body).toEqual(first.body);
      expect(await counts()).toEqual({ batches: 1, entries: 2 });
    });

    it('reenvio com outro corpo devolve o lote original (o id é a chave de idempotência)', async () => {
      const meal = await firstMeal();
      const id = newId();
      const first = await postBatch('2026-11-30', {
        id,
        mealId: meal.id,
        items: [{ foodId: arroz, grams: 100 }],
      });
      const again = await postBatch('2026-11-29', {
        id,
        mealId: meal.id,
        items: [{ foodId: banana, grams: 300 }],
      });
      expect(again.status).toBe(200);
      expect(again.body).toEqual(first.body);
      expect(await counts()).toEqual({ batches: 1, entries: 1 });
    });

    it('o mesmo lote novo enviado duas vezes ao mesmo tempo grava um lote só', async () => {
      const meal = await firstMeal();
      const batch = {
        id: newId(),
        mealId: meal.id,
        items: [
          { foodId: arroz, grams: 100 },
          { foodId: banana, grams: 80 },
          { foodId: arroz, grams: 20 },
        ],
      };
      const results = await Promise.all([
        postBatch('2026-11-30', batch),
        postBatch('2026-11-30', batch),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([200, 201]);
      expect(results[0]!.body).toEqual(results[1]!.body);
      expect(await counts()).toEqual({ batches: 1, entries: 3 });
    });

    it('corrida na PK do lote: o envio que perde responde como reenvio (200), sem duplicar', async () => {
      const meal = await firstMeal();
      const batch = { id: newId(), mealId: meal.id, items: [{ foodId: arroz, grams: 100 }] };
      const date = new Date('2026-11-30T00:00:00.000Z');
      let release!: () => void;
      const released = new Promise<void>((r) => (release = r));
      let inserted!: () => void;
      const insertedOnce = new Promise<void>((r) => (inserted = r));

      // Outro envio do mesmo lote, ainda sem COMMIT: o POST não o vê e esbarra na PK ao gravar.
      const other = ctx.prisma.$transaction(
        async (tx) => {
          await tx.batch.create({ data: { id: batch.id, userId: idA, mealId: meal.id, date } });
          const row = await tx.food.findUniqueOrThrow({ where: { id: arroz } });
          await tx.entry.create({
            data: {
              id: newId(),
              userId: idA,
              mealId: meal.id,
              batchId: batch.id,
              foodId: arroz,
              date,
              grams: 100,
              foodName: row.name,
              foodEmoji: row.emoji,
              per100Kcal: row.kcal,
              per100CarbG: row.carbG,
              per100ProteinG: row.proteinG,
              per100FatG: row.fatG,
              kcal: row.kcal,
              carbG: row.carbG,
              proteinG: row.proteinG,
              fatG: row.fatG,
            },
          });
          inserted();
          await released;
        },
        { timeout: 20_000 },
      );
      await insertedOnce;

      // `.then` dispara a requisição do supertest sem esperá-la.
      const post = postBatch('2026-11-30', batch).then((r) => r);
      // Espera o INSERT do POST ficar bloqueado esperando a outra transação.
      let blocked = false;
      for (let i = 0; i < 200 && !blocked; i++) {
        const [row] = await ctx.prisma.$queryRaw<{ waiting: number }[]>`
          SELECT count(*)::int AS waiting FROM pg_stat_activity
          WHERE datname = current_database()
            AND wait_event_type = 'Lock' AND query ILIKE '%INSERT INTO%batches%'`;
        blocked = (row?.waiting ?? 0) > 0;
        if (!blocked) await new Promise((r) => setTimeout(r, 25));
      }
      expect(blocked).toBe(true);
      release();
      await other;

      const res = await post;
      expect(res.status).toBe(200);
      expect(BatchResponseSchema.parse(res.body)).toMatchObject({
        batchId: batch.id,
        entries: [{ foodId: arroz, grams: 100, kcal: 124 }],
      });
      expect(await counts()).toEqual({ batches: 1, entries: 1 });
    });

    it('mais de 50 itens: 400', async () => {
      const meal = await firstMeal();
      const items = Array.from({ length: 51 }, () => ({ foodId: arroz, grams: 10 }));
      const res = await postBatch('2026-11-30', { id: newId(), mealId: meal.id, items });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION');
      expect(await counts()).toEqual({ batches: 0, entries: 0 });
    });

    it('5000 g de um alimento no limite (900 kcal, 100 g de macros) cabe na coluna: 201', async () => {
      const food = await ctx.http
        .post('/api/v1/foods')
        .set(auth(tokenA))
        .send({ name: 'Limite', emoji: '🧪', kcal: 900, carbG: 100, proteinG: 100, fatG: 100 });
      expect(food.status).toBe(201);
      const meal = await firstMeal();
      const res = await postBatch('2026-11-30', {
        id: newId(),
        mealId: meal.id,
        items: [{ foodId: food.body.id, grams: 5000 }],
      });
      expect(res.status).toBe(201);
      expect((res.body as BatchResponse).entries[0]).toMatchObject({
        grams: 5000,
        kcal: 45000,
        carbG: 5000,
        proteinG: 5000,
        fatG: 5000,
      });
    });

    it('falha atômica: segundo item inválido responde 422 com o índice e nada é gravado', async () => {
      const meal = await firstMeal();
      const res = await postBatch('2026-11-30', {
        id: newId(),
        mealId: meal.id,
        items: [
          { foodId: arroz, grams: 100 },
          { foodId: newId(), grams: 100 },
        ],
      });
      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe('UNPROCESSABLE');
      expect(res.body.error.fields).toEqual({ 'items.1.foodId': expect.any(String) });
      expect(await counts()).toEqual({ batches: 0, entries: 0 });
    });

    it('alimento excluído ou de outro usuário: 422 com o índice do item', async () => {
      const own = await ctx.http
        .post('/api/v1/foods')
        .set(auth(tokenA))
        .send({ name: 'Bolo', emoji: '🍰', kcal: 300, carbG: 40, proteinG: 5, fatG: 10 });
      expect(own.status).toBe(201);
      expect((await ctx.http.delete(`/api/v1/foods/${own.body.id}`).set(auth(tokenA))).status).toBe(
        204,
      );
      const ofB = await ctx.http
        .post('/api/v1/foods')
        .set(auth(tokenB))
        .send({ name: 'Torta', emoji: '🥧', kcal: 300, carbG: 40, proteinG: 5, fatG: 10 });
      expect(ofB.status).toBe(201);

      const meal = await firstMeal();
      const res = await postBatch('2026-11-30', {
        id: newId(),
        mealId: meal.id,
        items: [
          { foodId: own.body.id, grams: 100 },
          { foodId: arroz, grams: 100 },
          { foodId: ofB.body.id, grams: 100 },
        ],
      });
      expect(res.status).toBe(422);
      expect(Object.keys(res.body.error.fields).sort()).toEqual(['items.0.foodId', 'items.2.foodId']);
      expect(await counts()).toEqual({ batches: 0, entries: 0 });
    });

    it('refeição arquivada ou de outro usuário: 422', async () => {
      const [m0, m1] = await meals();
      expect((await ctx.http.post(`/api/v1/meals/${m1!.id}/archive`).set(auth(tokenA))).status).toBe(
        200,
      );
      const archived = await postBatch('2026-11-30', {
        id: newId(),
        mealId: m1!.id,
        items: [{ foodId: arroz, grams: 100 }],
      });
      expect(archived.status).toBe(422);
      const ofA = await postBatch(
        '2026-11-30',
        { id: newId(), mealId: m0!.id, items: [{ foodId: arroz, grams: 100 }] },
        tokenB,
      );
      expect(ofA.status).toBe(422);
      expect(await counts()).toEqual({ batches: 0, entries: 0 });
    });

    it('o dia vem do cliente: com o relógio em 2026-12-01T02:30Z, grava 2026-11-30', async () => {
      expect(new Date().toISOString()).toBe(NOW);
      const meal = await firstMeal();
      const res = await postBatch('2026-11-30', {
        id: newId(),
        mealId: meal.id,
        items: [{ foodId: arroz, grams: 100 }],
      });
      expect(res.status).toBe(201);
      const [batch] = await ctx.prisma.batch.findMany();
      const [entry] = await ctx.prisma.entry.findMany();
      expect(batch!.date.toISOString().slice(0, 10)).toBe('2026-11-30');
      expect(entry!.date.toISOString().slice(0, 10)).toBe('2026-11-30');
      expect((await getDay('2026-11-30')).totals.kcal).toBe(124);
      expect((await getDay('2026-12-01')).totals.kcal).toBe(0);
    });
  });

  describe('passado congelado', () => {
    it('editar o alimento não altera o registro; PATCH {grams: 80} usa o per100 congelado', async () => {
      const food = { name: 'Bolo da vó', emoji: '🍰', kcal: 350, carbG: 50, proteinG: 6, fatG: 12.5 };
      const created = await ctx.http.post('/api/v1/foods').set(auth(tokenA)).send(food);
      expect(created.status).toBe(201);
      const meal = await firstMeal();
      const batch = await postBatch('2026-11-30', {
        id: newId(),
        mealId: meal.id,
        items: [{ foodId: created.body.id, grams: 200 }],
      });
      expect(batch.status).toBe(201);
      const entry = (batch.body as BatchResponse).entries[0]!;

      const edited = await ctx.http
        .patch(`/api/v1/foods/${created.body.id}`)
        .set(auth(tokenA))
        .send({ ...food, name: 'Bolo novo', emoji: '🎂', kcal: 100, carbG: 10, proteinG: 1, fatG: 1 });
      expect(edited.status).toBe(200);

      const day = await getDay('2026-11-30');
      expect(day.meals[0]!.entries).toEqual([entry]);
      expect(entry).toMatchObject({ foodName: 'Bolo da vó', foodEmoji: '🍰', kcal: 700 });

      const patched = await ctx.http
        .patch(`/api/v1/entries/${entry.id}`)
        .set(auth(tokenA))
        .send({ grams: 80 });
      expect(patched.status).toBe(200);
      expectNumbers(patched.body);
      const per100 = { kcal: 350, carbG: 50, proteinG: 6, fatG: 12.5 };
      expect(EntrySchema.parse(patched.body)).toEqual({
        ...entry,
        grams: 80,
        per100,
        ...scalePer100(per100, 80),
      });
      expect((await getDay('2026-11-30')).totals).toEqual(scalePer100(per100, 80));
    });

    it('PATCH devolve 404 se o registro some entre a leitura e a gravação', async () => {
      const meal = await firstMeal();
      const batch = await postBatch('2026-11-30', {
        id: newId(),
        mealId: meal.id,
        items: [{ foodId: arroz, grams: 100 }],
      });
      const entry = (batch.body as BatchResponse).entries[0]!;
      const repo = ctx.app.get(EntriesRepository);
      const find = repo.findOwned.bind(repo);
      const spy = vi.spyOn(repo, 'findOwned').mockImplementationOnce(async (userId, id) => {
        const row = await find(userId, id);
        await ctx.prisma.entry.delete({ where: { id } });
        return row;
      });

      try {
        const res = await ctx.http
          .patch(`/api/v1/entries/${entry.id}`)
          .set(auth(tokenA))
          .send({ grams: 80 });
        expect(res.status).toBe(404);
        expect(await ctx.prisma.entry.count({ where: { id: entry.id } })).toBe(0);
      } finally {
        spy.mockRestore();
      }
    });

    it('PATCH com gramas inválidos: 400', async () => {
      const meal = await firstMeal();
      const batch = await postBatch('2026-11-30', {
        id: newId(),
        mealId: meal.id,
        items: [{ foodId: arroz, grams: 100 }],
      });
      const entry = (batch.body as BatchResponse).entries[0]!;
      for (const grams of [0, 5001]) {
        const res = await ctx.http
          .patch(`/api/v1/entries/${entry.id}`)
          .set(auth(tokenA))
          .send({ grams });
        expect(res.status).toBe(400);
      }
    });

    it('DELETE remove o registro: 204 e some do dia', async () => {
      const meal = await firstMeal();
      const batch = await postBatch('2026-11-30', {
        id: newId(),
        mealId: meal.id,
        items: [
          { foodId: arroz, grams: 100 },
          { foodId: banana, grams: 100 },
        ],
      });
      const [first, second] = (batch.body as BatchResponse).entries;
      const res = await ctx.http.delete(`/api/v1/entries/${first!.id}`).set(auth(tokenA));
      expect(res.status).toBe(204);
      const day = await getDay('2026-11-30');
      expect(day.meals[0]!.entries).toEqual([second]);
      expect(day.totals).toEqual(sumMacros([second!]));
      expect((await ctx.http.delete(`/api/v1/entries/${first!.id}`).set(auth(tokenA))).status).toBe(
        404,
      );
    });
  });

  it('refeição arquivada aparece no dia em que tem registro, e só nele', async () => {
    const [, m1] = await meals();
    const res = await postBatch('2026-11-30', {
      id: newId(),
      mealId: m1!.id,
      items: [{ foodId: arroz, grams: 100 }],
    });
    expect(res.status).toBe(201);
    expect((await ctx.http.post(`/api/v1/meals/${m1!.id}/archive`).set(auth(tokenA))).status).toBe(
      200,
    );

    const withEntry = await getDay('2026-11-30');
    const archived = withEntry.meals.find((m) => m.id === m1!.id);
    expect(archived).toMatchObject({ archived: true, entries: [{ foodId: arroz }] });
    expect(withEntry.meals).toHaveLength(4);
    expect(withEntry.totals.kcal).toBe(124);

    const without = await getDay('2026-11-29');
    expect(without.meals.map((m) => m.id)).not.toContain(m1!.id);
    expect(without.meals).toHaveLength(3);
  });

  it('metas por dia: com a meta alterada em 2026-11-20, o dia 2026-11-19 usa a antiga', async () => {
    const goal = (effectiveFrom: string, kcal: number) =>
      ctx.prisma.goal.create({
        data: {
          id: newId(),
          userId: idA,
          effectiveFrom: new Date(`${effectiveFrom}T00:00:00.000Z`),
          kcal,
          carbG: 100,
          proteinG: 100,
          fatG: 50,
          source: 'manual',
        },
      });
    await goal('2026-11-01', 1800);
    await goal('2026-11-20', 2500);

    expect((await getDay('2026-11-19')).goals).toMatchObject({
      effectiveFrom: '2026-11-01',
      kcal: 1800,
    });
    expect((await getDay('2026-11-20')).goals).toMatchObject({
      effectiveFrom: '2026-11-20',
      kcal: 2500,
    });
  });

  describe('isolamento', () => {
    let entry: Entry;
    let batchId: string;

    beforeEach(async () => {
      const meal = await firstMeal();
      batchId = newId();
      const res = await postBatch('2026-11-30', {
        id: batchId,
        mealId: meal.id,
        items: [{ foodId: arroz, grams: 100 }],
      });
      entry = (res.body as BatchResponse).entries[0]!;
    });

    it('B não vê os registros de A', async () => {
      const day: Day = await getDay('2026-11-30', tokenB);
      expect(day.meals.flatMap((m) => m.entries)).toEqual([]);
      expect(day.totals.kcal).toBe(0);
      const mealsB = await meals(tokenB);
      expect(day.meals.map((m) => m.id)).toEqual(mealsB.map((m) => m.id));
    });

    it('PATCH e DELETE de B no registro de A: 404, e o registro fica intacto', async () => {
      const patch = await ctx.http
        .patch(`/api/v1/entries/${entry.id}`)
        .set(auth(tokenB))
        .send({ grams: 10 });
      expect(patch.status).toBe(404);
      const del = await ctx.http.delete(`/api/v1/entries/${entry.id}`).set(auth(tokenB));
      expect(del.status).toBe(404);
      const day = await getDay('2026-11-30');
      expect(day.meals[0]!.entries).toEqual([entry]);
    });

    it('o id de lote de A usado por B: 409', async () => {
      const mealB = await firstMeal(tokenB);
      const res = await postBatch(
        '2026-11-30',
        { id: batchId, mealId: mealB.id, items: [{ foodId: arroz, grams: 100 }] },
        tokenB,
      );
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('CONFLICT');
      expect(await counts()).toEqual({ batches: 1, entries: 1 });
    });
  });

  describe('GET /api/v1/days/marks', () => {
    const getMarks = async (from: string, to: string, token = tokenA) => {
      const res = await ctx.http.get('/api/v1/days/marks').query({ from, to }).set(auth(token));
      expect(res.status).toBe(200);
      expectNumbers(res.body);
      return DayMarksSchema.parse(res.body);
    };

    it('valida datas (400) e rejeita intervalo invertido ou acima de 62 dias (422)', async () => {
      expect(
        (await ctx.http.get('/api/v1/days/marks').set(auth(tokenA))).status,
      ).toBe(400);
      expect(
        (
          await ctx.http
            .get('/api/v1/days/marks')
            .query({ from: '2026-02-30', to: '2026-03-01' })
            .set(auth(tokenA))
        ).status,
      ).toBe(400);

      const reversed = await ctx.http
        .get('/api/v1/days/marks')
        .query({ from: '2026-11-10', to: '2026-11-09' })
        .set(auth(tokenA));
      expect(reversed.status).toBe(422);
      expect(reversed.body.error.code).toBe('UNPROCESSABLE');

      const tooLong = await ctx.http
        .get('/api/v1/days/marks')
        .query({ from: '2026-07-01', to: '2026-09-01' })
        .set(auth(tokenA));
      expect(tooLong.status).toBe(422);
      expect(tooLong.body.error.code).toBe('UNPROCESSABLE');

      // 62 dias inclusivos (julho + agosto) e intervalo de 1 dia são aceitos.
      expect(await getMarks('2026-07-01', '2026-08-31')).toEqual([]);
      expect(await getMarks('2026-11-30', '2026-11-30')).toEqual([]);
    });

    it('agrega kcal só dos dias com alimento, aplica a meta vigente em cada data e isola usuários', async () => {
      const goal = (effectiveFrom: string, kcal: number) =>
        ctx.prisma.goal.create({
          data: {
            id: newId(),
            userId: idA,
            effectiveFrom: new Date(`${effectiveFrom}T00:00:00.000Z`),
            kcal,
            carbG: 100,
            proteinG: 100,
            fatG: 50,
            source: 'manual',
          },
        });
      // Meta inicial de createUserWithDefaults é 2026-11-30 (2000 kcal).
      await goal('2026-11-10', 1800);
      await goal('2026-11-20', 2500);

      const zeroFood = await ctx.http
        .post('/api/v1/foods')
        .set(auth(tokenA))
        .send({ name: 'Café puro', emoji: '☕', kcal: 0, carbG: 0, proteinG: 0, fatG: 0 });
      expect(zeroFood.status).toBe(201);

      const [m0, m1] = await meals();
      // Dia antes de todas as metas -> usa a mais antiga (1800).
      expect(
        (
          await postBatch('2026-11-05', {
            id: newId(),
            mealId: m0!.id,
            items: [{ foodId: arroz, grams: 100 }],
          })
        ).status,
      ).toBe(201);
      // Dia com duas refeições e alimento 0 kcal + alimento normal (usa meta de 11-10: 1800).
      expect(
        (
          await postBatch('2026-11-19', {
            id: newId(),
            mealId: m0!.id,
            items: [{ foodId: arroz, grams: 150 }],
          })
        ).status,
      ).toBe(201);
      expect(
        (
          await postBatch('2026-11-19', {
            id: newId(),
            mealId: m1!.id,
            items: [{ foodId: banana, grams: 100 }],
          })
        ).status,
      ).toBe(201);
      // Dia só com alimento 0 kcal ainda aparece com kcal 0 (usa meta de 11-20: 2500).
      expect(
        (
          await postBatch('2026-11-20', {
            id: newId(),
            mealId: m0!.id,
            items: [{ foodId: zeroFood.body.id, grams: 200 }],
          })
        ).status,
      ).toBe(201);
      // Dia fora do intervalo não aparece.
      expect(
        (
          await postBatch('2026-12-01', {
            id: newId(),
            mealId: m0!.id,
            items: [{ foodId: arroz, grams: 100 }],
          })
        ).status,
      ).toBe(201);

      const arrozPer100 = { kcal: 124, carbG: 25.8, proteinG: 2.6, fatG: 1 };
      const bananaRow = await ctx.prisma.food.findUniqueOrThrow({ where: { id: banana } });
      const expectedNov19 = sumMacros([
        scalePer100(arrozPer100, 150),
        {
          kcal: bananaRow.kcal.toNumber(),
          carbG: bananaRow.carbG.toNumber(),
          proteinG: bananaRow.proteinG.toNumber(),
          fatG: bananaRow.fatG.toNumber(),
        },
      ]).kcal;

      const marksA = await getMarks('2026-11-01', '2026-11-30', tokenA);
      expect(marksA).toEqual([
        { date: '2026-11-05', kcal: 124, goalKcal: 1800 },
        { date: '2026-11-19', kcal: expectedNov19, goalKcal: 1800 },
        { date: '2026-11-20', kcal: 0, goalKcal: 2500 },
      ]);

      // B não vê os registros de A.
      expect(await getMarks('2026-11-01', '2026-11-30', tokenB)).toEqual([]);
    });
  });
});
