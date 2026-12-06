import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { newId } from '@vega/domain';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ensureTacoSeeded } from '../src/catalog/taco/ensure-seeded.js';
import { seedTaco } from '../src/catalog/taco/seed.js';
import { testDatabaseUrl } from './support/db.js';

const fixtures = resolve(__dirname, 'fixtures/taco-mini');

describe('seed da TACO', () => {
  const prisma = new PrismaClient({ datasourceUrl: testDatabaseUrl() });
  const tacoCount = () => prisma.food.count({ where: { source: 'taco' } });
  const copyFixtures = () => {
    const dir = mkdtempSync(join(tmpdir(), 'taco-'));
    cpSync(fixtures, dir, { recursive: true });
    return dir;
  };

  beforeAll(async () => {
    await prisma.$executeRawUnsafe('TRUNCATE TABLE entries, favorites');
    await prisma.$executeRawUnsafe("DELETE FROM foods WHERE source = 'taco'");
  });

  afterAll(async () => {
    await prisma.$executeRawUnsafe('TRUNCATE TABLE entries, favorites');
    await prisma.$executeRawUnsafe("DELETE FROM foods WHERE source = 'taco'");
    await prisma.$disconnect();
  });

  it('ensureTacoSeeded cadastra num banco vazio e não faz nada na segunda chamada', async () => {
    expect(await tacoCount()).toBe(0);
    await ensureTacoSeeded(prisma, fixtures);
    expect(await tacoCount()).toBe(5);

    await prisma.food.update({ where: { source_externalId: { source: 'taco', externalId: '1' } }, data: { name: 'Mudado' } });
    await ensureTacoSeeded(prisma, fixtures);
    const food = await prisma.food.findUniqueOrThrow({
      where: { source_externalId: { source: 'taco', externalId: '1' } },
    });
    expect(food.name).toBe('Mudado');
    expect(await tacoCount()).toBe(5);
  });

  it('rodar duas vezes mantém as linhas e atualiza valores alterados no CSV', async () => {
    const dir = copyFixtures();
    await seedTaco(prisma, dir);
    await seedTaco(prisma, dir);
    expect(await tacoCount()).toBe(5);

    const food = await prisma.food.findUniqueOrThrow({
      where: { source_externalId: { source: 'taco', externalId: '1' } },
    });
    expect(food).toMatchObject({ name: 'Arroz, integral, cozido', emoji: '🍚', category: 'Cereais e derivados' });
    expect(Number(food.kcal)).toBe(124);
    expect(Number(food.fiberG)).toBe(2.7);
    expect(food.ownerId).toBeNull();
    expect(food.nutrients).toMatchObject({ sodium: 1, cholesterol: null });

    const file = join(dir, 'nutrients.csv');
    writeFileSync(file, readFileSync(file, 'utf8').replace('1,70.1,124,517', '1,70.1,130,517'));
    await seedTaco(prisma, dir);
    const updated = await prisma.food.findUniqueOrThrow({
      where: { source_externalId: { source: 'taco', externalId: '1' } },
    });
    expect(Number(updated.kcal)).toBe(130);
    expect(await tacoCount()).toBe(5);
  });

  it('emoji fora das regras faz o seed falhar citando o taco_id', async () => {
    const dir = copyFixtures();
    const file = join(dir, 'emoji.csv');
    writeFileSync(file, readFileSync(file, 'utf8').replace('🍌', '🫛'));
    await expect(seedTaco(prisma, dir)).rejects.toThrow(/182/);
  });

  it('linha faltando no emoji.csv faz o seed falhar citando o taco_id', async () => {
    const dir = copyFixtures();
    const file = join(dir, 'emoji.csv');
    writeFileSync(file, readFileSync(file, 'utf8').replace(/^517,.*\n/m, ''));
    await expect(seedTaco(prisma, dir)).rejects.toThrow(/517/);
  });

  it('remove do catálogo alimentos que saíram do CSV: apaga se sem uso, soft delete se referenciado', async () => {
    const dir = copyFixtures();
    await seedTaco(prisma, dir);
    const byId = (externalId: string) =>
      prisma.food.findUnique({ where: { source_externalId: { source: 'taco', externalId } } });
    const used = await byId('561');
    const favorited = await byId('182');
    const unused = await byId('517');
    const userId = newId();
    await prisma.user.create({ data: { id: userId, email: 'rm@x.com', passwordHash: 'x', name: 'Rm' } });
    await prisma.favorite.create({ data: { userId, foodId: favorited!.id } });
    const mealId = newId();
    await prisma.meal.create({ data: { id: mealId, userId, name: 'Almoço', emoji: '🍽️', position: 0 } });
    const batchId = newId();
    await prisma.batch.create({ data: { id: batchId, userId, mealId, date: new Date('2026-11-30') } });
    await prisma.entry.create({
      data: {
        id: newId(), userId, mealId, batchId, foodId: used!.id, date: new Date('2026-11-30'), grams: 100,
        foodName: used!.name, foodEmoji: used!.emoji,
        per100Kcal: 76, per100CarbG: 13.6, per100ProteinG: 4.8, per100FatG: 0.5,
        kcal: 76, carbG: 13.6, proteinG: 4.8, fatG: 0.5,
      },
    });

    const kept = readFileSync(join(dir, 'food.csv'), 'utf8')
      .split('\r\n')
      .filter((line) => !/^(561|182|517),/.test(line))
      .join('\r\n');
    writeFileSync(join(dir, 'food.csv'), kept);
    await seedTaco(prisma, dir);

    expect(await byId('517')).toBeNull();
    expect(unused).not.toBeNull();
    expect((await byId('561'))?.deletedAt).toBeInstanceOf(Date);
    expect((await byId('182'))?.deletedAt).toBeInstanceOf(Date);
    expect((await byId('1'))?.deletedAt).toBeNull();

    // Voltando ao CSV completo, os alimentos reaparecem.
    await seedTaco(prisma, copyFixtures());
    expect((await byId('561'))?.deletedAt).toBeNull();
    expect(await tacoCount()).toBe(5);

    await prisma.$executeRawUnsafe('TRUNCATE TABLE entries, favorites, batches, meals');
    await prisma.$executeRawUnsafe('DELETE FROM users');
  });

  it('mudar o emoji do alimento muda foods.emoji mas não o snapshot do diário', async () => {
    const dir = copyFixtures();
    await seedTaco(prisma, dir);
    const food = await prisma.food.findUniqueOrThrow({
      where: { source_externalId: { source: 'taco', externalId: '182' } },
    });
    const userId = newId();
    const mealId = newId();
    const batchId = newId();
    await prisma.user.create({ data: { id: userId, email: 'seed@x.com', passwordHash: 'x', name: 'Seed' } });
    await prisma.meal.create({ data: { id: mealId, userId, name: 'Café', emoji: '☕', position: 0 } });
    await prisma.batch.create({ data: { id: batchId, userId, mealId, date: new Date('2026-11-30') } });
    const entry = await prisma.entry.create({
      data: {
        id: newId(), userId, mealId, batchId, foodId: food.id, date: new Date('2026-11-30'), grams: 100,
        foodName: food.name, foodEmoji: food.emoji,
        per100Kcal: 98, per100CarbG: 26, per100ProteinG: 1.3, per100FatG: 0.1,
        kcal: 98, carbG: 26, proteinG: 1.3, fatG: 0.1,
      },
    });

    const file = join(dir, 'emoji.csv');
    writeFileSync(file, readFileSync(file, 'utf8').replace('🍌', '🍎'));
    await seedTaco(prisma, dir);

    expect((await prisma.food.findUniqueOrThrow({ where: { id: food.id } })).emoji).toBe('🍎');
    expect((await prisma.entry.findUniqueOrThrow({ where: { id: entry.id } })).foodEmoji).toBe('🍌');

    await prisma.$executeRawUnsafe('TRUNCATE TABLE entries, batches, meals');
    await prisma.$executeRawUnsafe('DELETE FROM users');
  });
});
