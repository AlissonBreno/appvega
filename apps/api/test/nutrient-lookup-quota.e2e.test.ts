import { NUTRIENT_LOOKUP_DAILY_LIMIT } from '@vega/domain';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AccountService } from '../src/account/account.service.js';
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
