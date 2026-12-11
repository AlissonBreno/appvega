import { newId, NUTRIENT_LOOKUP_DAILY_LIMIT, saoPauloDayRange } from '@vega/domain';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AccountService } from '../src/account/account.service.js';
import { LoginAttemptsService } from '../src/auth/login-attempts.service.js';
import { NutrientLookupQuota } from '../src/catalog/nutrient-lookup-quota.js';
import { createTestApp } from './support/app.js';
import { resetDb } from './support/db.js';

describe('NutrientLookupQuota', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>;
  let quota: NutrientLookupQuota;
  let userId: string;

  beforeAll(async () => {
    ctx = await createTestApp();
    quota = ctx.app.get(NutrientLookupQuota);
  });

  beforeEach(async () => {
    await resetDb(ctx.prisma);
    const user = await ctx.app.get(AccountService).createUserWithDefaults({
      email: 'cota@example.com',
      name: 'Ana',
      password: 'senha-forte-123',
      today: '2026-12-11',
    });
    userId = user.id;
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  it('reserva até 10 no dia de São Paulo e a 11ª não grava', async () => {
    const now = new Date('2026-12-11T15:00:00.000Z');
    for (let i = 0; i < NUTRIENT_LOOKUP_DAILY_LIMIT; i += 1) {
      expect(await quota.reserve(userId, now)).toBe('reserved');
    }
    expect(await quota.reserve(userId, now)).toBe('limit');
    expect(await ctx.prisma.nutrientLookupUse.count()).toBe(NUTRIENT_LOOKUP_DAILY_LIMIT);
  });

  it('o dia seguinte libera de novo', async () => {
    const today = new Date('2026-12-11T15:00:00.000Z');
    for (let i = 0; i < NUTRIENT_LOOKUP_DAILY_LIMIT; i += 1) {
      await quota.reserve(userId, today);
    }
    expect(await quota.reserve(userId, new Date('2026-12-12T15:00:00.000Z'))).toBe('reserved');
  });
});

describe('GET /api/v1/foods/nutrient-lookup-quota', () => {
  const password = 'senha-forte-123';
  let ctx: Awaited<ReturnType<typeof createTestApp>>;
  let token: string;
  let userId: string;

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  beforeEach(async () => {
    await resetDb(ctx.prisma);
    ctx.app.get(LoginAttemptsService).clear();
    const user = await ctx.app.get(AccountService).createUserWithDefaults({
      email: 'cota-leitura@example.com',
      name: 'Ana',
      password,
      today: '2026-12-11',
    });
    userId = user.id;
    const res = await ctx.http
      .post('/api/v1/auth/login')
      .set('x-forwarded-for', '203.0.113.20')
      .send({ email: 'cota-leitura@example.com', password });
    token = (res.body as { accessToken: string }).accessToken;
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  it('lê a contagem do dia de São Paulo e não grava linha', async () => {
    const now = new Date();
    const { start, end } = saoPauloDayRange(now);
    const first = await ctx.http
      .get('/api/v1/foods/nutrient-lookup-quota')
      .set({ Authorization: `Bearer ${token}` });

    expect(first.status).toBe(200);
    expect(first.body).toEqual({ used: 0, limit: 10, resetsAt: end.toISOString() });
    expect(await ctx.prisma.nutrientLookupUse.count()).toBe(0);

    const createdAt = new Date(start.getTime() + 60 * 60 * 1000);
    await ctx.prisma.nutrientLookupUse.createMany({
      data: [
        { id: newId(), userId, createdAt },
        { id: newId(), userId, createdAt },
      ],
    });

    const second = await ctx.http
      .get('/api/v1/foods/nutrient-lookup-quota')
      .set({ Authorization: `Bearer ${token}` });
    expect(second.status).toBe(200);
    expect(second.body).toMatchObject({ used: 2, limit: 10, resetsAt: end.toISOString() });

    const third = await ctx.http
      .get('/api/v1/foods/nutrient-lookup-quota')
      .set({ Authorization: `Bearer ${token}` });
    expect(third.body.used).toBe(2);
    expect(await ctx.prisma.nutrientLookupUse.count()).toBe(2);
  });
});
