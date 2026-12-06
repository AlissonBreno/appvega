import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { newId } from '@vega/domain';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { resetDb, testDatabaseUrl } from './support/db.js';

const apiRoot = resolve(__dirname, '..');

describe('schema do banco', () => {
  const prisma = new PrismaClient();

  beforeAll(async () => {
    await prisma.$connect();
  });

  beforeEach(async () => {
    await resetDb(prisma);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  const createUser = () =>
    prisma.user.create({
      data: { id: newId(), email: `u-${newId()}@vega.test`, passwordHash: 'x', name: 'Usuária' },
    });

  const createMeal = (userId: string, name: string, archivedAt: Date | null = null) =>
    prisma.meal.create({
      data: { id: newId(), userId, name, emoji: '🍽️', position: 1, archivedAt },
    });

  it('cria os índices manuais da migração', async () => {
    const rows = await prisma.$queryRaw<{ indexname: string }[]>`
      SELECT indexname FROM pg_indexes
      WHERE schemaname = 'public'
        AND indexname IN ('meals_user_active_name_uq', 'foods_name_trgm_idx')
    `;

    expect(rows.map((r) => r.indexname).sort()).toEqual([
      'foods_name_trgm_idx',
      'meals_user_active_name_uq',
    ]);
  });

  it('recusa duas refeições ativas com o mesmo nome, sem diferenciar maiúsculas', async () => {
    const user = await createUser();
    await createMeal(user.id, 'Almoço');

    await expect(createMeal(user.id, 'almoço')).rejects.toMatchObject({ code: 'P2002' });
  });

  it('aceita o mesmo nome quando a refeição anterior está arquivada', async () => {
    const user = await createUser();
    await createMeal(user.id, 'Almoço', new Date());

    await expect(createMeal(user.id, 'almoço')).resolves.toMatchObject({ name: 'almoço' });
  });

  it('não tem drift entre o banco migrado e o schema.prisma', () => {
    const result = spawnSync(
      resolve(apiRoot, 'node_modules/.bin/prisma'),
      [
        'migrate',
        'diff',
        '--from-url',
        testDatabaseUrl(),
        '--to-schema-datamodel',
        'prisma/schema.prisma',
        '--exit-code',
      ],
      { cwd: apiRoot, encoding: 'utf8' },
    );

    expect({ status: result.status, stdout: result.stdout }).toEqual({
      status: 0,
      stdout: expect.stringContaining('No difference detected'),
    });
  });

  describe('integridade do histórico', () => {
    const createFood = (ownerId: string | null, source = 'user') =>
      prisma.food.create({
        data: {
          id: newId(),
          ownerId,
          source,
          externalId: source === 'taco' ? `schema-test-${newId()}` : null,
          name: 'Bolo',
          emoji: '🍰',
          kcal: 300,
          carbG: 40,
          proteinG: 5,
          fatG: 10,
        },
      });

    /** Usuária com refeição, alimento próprio, lote, registro, meta, peso e favorito. */
    const seedHistory = async () => {
      const user = await createUser();
      const meal = await createMeal(user.id, 'Almoço');
      const food = await createFood(user.id);
      const date = new Date('2026-11-30T00:00:00.000Z');
      const batch = await prisma.batch.create({
        data: { id: newId(), userId: user.id, mealId: meal.id, date },
      });
      await prisma.entry.create({
        data: {
          id: newId(),
          userId: user.id,
          mealId: meal.id,
          batchId: batch.id,
          foodId: food.id,
          date,
          grams: 100,
          foodName: food.name,
          foodEmoji: food.emoji,
          per100Kcal: 300,
          per100CarbG: 40,
          per100ProteinG: 5,
          per100FatG: 10,
          kcal: 300,
          carbG: 40,
          proteinG: 5,
          fatG: 10,
        },
      });
      await prisma.goal.create({
        data: {
          id: newId(),
          userId: user.id,
          effectiveFrom: date,
          kcal: 2000,
          carbG: 250,
          proteinG: 100,
          fatG: 70,
          source: 'manual',
        },
      });
      await prisma.weight.create({ data: { userId: user.id, date, weightKg: 80 } });
      await prisma.favorite.create({ data: { userId: user.id, foodId: food.id } });
      return { user, meal, food };
    };

    it('não deixa apagar de vez uma refeição ou um alimento que têm registros (FK NO ACTION)', async () => {
      const { meal, food } = await seedHistory();

      await expect(prisma.$executeRaw`DELETE FROM meals WHERE id = ${meal.id}::uuid`).rejects.toThrow(
        /foreign key/i,
      );
      await expect(prisma.$executeRaw`DELETE FROM foods WHERE id = ${food.id}::uuid`).rejects.toThrow(
        /foreign key/i,
      );
      expect(await prisma.meal.count({ where: { id: meal.id } })).toBe(1);
      expect(await prisma.food.count({ where: { id: food.id } })).toBe(1);
    });

    it('apagar a usuária remove em cascata refeições, lotes, registros, metas, pesos, favoritos e alimentos próprios', async () => {
      const { user } = await seedHistory();
      const other = await seedHistory();

      await prisma.user.delete({ where: { id: user.id } });

      const where = { userId: user.id };
      expect({
        meals: await prisma.meal.count({ where }),
        batches: await prisma.batch.count({ where }),
        entries: await prisma.entry.count({ where }),
        goals: await prisma.goal.count({ where }),
        weights: await prisma.weight.count({ where }),
        favorites: await prisma.favorite.count({ where }),
        foods: await prisma.food.count({ where: { ownerId: user.id } }),
      }).toEqual({ meals: 0, batches: 0, entries: 0, goals: 0, weights: 0, favorites: 0, foods: 0 });
      // Os dados da outra usuária ficam intactos.
      expect(await prisma.entry.count({ where: { userId: other.user.id } })).toBe(1);
      expect(await prisma.food.count({ where: { ownerId: other.user.id } })).toBe(1);
    });

    it('resetDb preserva os alimentos da TACO', async () => {
      const taco = await createFood(null, 'taco');
      const own = await createFood((await createUser()).id);
      try {
        await resetDb(prisma);
        expect(await prisma.food.count({ where: { id: taco.id } })).toBe(1);
        expect(await prisma.food.count({ where: { id: own.id } })).toBe(0);
      } finally {
        await prisma.food.delete({ where: { id: taco.id } });
      }
    });
  });
});
