import { Injectable } from '@nestjs/common';
import { type Entry, EntrySchema, type Macros, round1 } from '@vega/domain';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import type { Db } from './meals.repository.js';

type EntryRow = Prisma.EntryGetPayload<object>;

/** Valores congelados de um registro novo (cópia do alimento e porção já calculada). */
export interface NewEntry {
  id: string;
  foodId: string;
  grams: number;
  foodName: string;
  foodEmoji: string;
  per100: Macros;
  portion: Macros;
}

export const toDate = (day: string) => new Date(`${day}T00:00:00.000Z`);

const num = (d: Prisma.Decimal): number => d.toNumber();

export const per100Of = (row: EntryRow): Macros => ({
  kcal: num(row.per100Kcal),
  carbG: num(row.per100CarbG),
  proteinG: num(row.per100ProteinG),
  fatG: num(row.per100FatG),
});

export const toEntry = (row: EntryRow): Entry =>
  EntrySchema.parse({
    id: row.id,
    mealId: row.mealId,
    foodId: row.foodId,
    foodName: row.foodName,
    foodEmoji: row.foodEmoji,
    grams: num(row.grams),
    per100: per100Of(row),
    kcal: num(row.kcal),
    carbG: num(row.carbG),
    proteinG: num(row.proteinG),
    fatG: num(row.fatG),
  });

const ORDER: Prisma.EntryOrderByWithRelationInput[] = [{ createdAt: 'asc' }, { id: 'asc' }];

@Injectable()
export class EntriesRepository {
  constructor(private readonly prisma: PrismaService) {}

  async listByDay(userId: string, day: string): Promise<Entry[]> {
    const rows = await this.prisma.entry.findMany({
      where: { userId, date: toDate(day) },
      orderBy: ORDER,
    });
    return rows.map(toEntry);
  }

  async sumKcalByDay(
    userId: string,
    from: string,
    to: string,
  ): Promise<{ date: string; kcal: number }[]> {
    const rows = await this.prisma.entry.groupBy({
      by: ['date'],
      where: {
        userId,
        date: { gte: toDate(from), lte: toDate(to) },
      },
      _sum: { kcal: true },
      orderBy: { date: 'asc' },
    });
    return rows.map((row) => ({
      date: row.date.toISOString().slice(0, 10),
      kcal: round1(row._sum.kcal?.toNumber() ?? 0),
    }));
  }

  async listByBatch(batchId: string, db: Db = this.prisma): Promise<Entry[]> {
    const rows = await db.entry.findMany({ where: { batchId }, orderBy: ORDER });
    return rows.map(toEntry);
  }

  async createMany(
    batch: { id: string; userId: string; mealId: string; date: Date },
    entries: NewEntry[],
    db: Db,
  ): Promise<void> {
    await db.entry.createMany({
      data: entries.map((e) => ({
        id: e.id,
        userId: batch.userId,
        mealId: batch.mealId,
        batchId: batch.id,
        foodId: e.foodId,
        date: batch.date,
        grams: e.grams,
        foodName: e.foodName,
        foodEmoji: e.foodEmoji,
        per100Kcal: e.per100.kcal,
        per100CarbG: e.per100.carbG,
        per100ProteinG: e.per100.proteinG,
        per100FatG: e.per100.fatG,
        kcal: e.portion.kcal,
        carbG: e.portion.carbG,
        proteinG: e.portion.proteinG,
        fatG: e.portion.fatG,
      })),
    });
  }

  findOwned(userId: string, id: string): Promise<EntryRow | null> {
    return this.prisma.entry.findFirst({ where: { id, userId } });
  }

  /**
   * Atualiza a porção só se o registro ainda for do usuário. `null` quando ele sumiu entre a
   * leitura e a gravação (o `update` por id sozinho viraria 500).
   */
  async updatePortion(
    userId: string,
    id: string,
    grams: number,
    portion: Macros,
  ): Promise<Entry | null> {
    const { count } = await this.prisma.entry.updateMany({
      where: { id, userId },
      data: {
        grams,
        kcal: portion.kcal,
        carbG: portion.carbG,
        proteinG: portion.proteinG,
        fatG: portion.fatG,
      },
    });
    if (count === 0) return null;
    const row = await this.findOwned(userId, id);
    return row ? toEntry(row) : null;
  }

  /** Apaga o registro do usuário. Devolve `false` se não existe ou é de outro usuário. */
  async deleteOwned(userId: string, id: string): Promise<boolean> {
    const { count } = await this.prisma.entry.deleteMany({ where: { id, userId } });
    return count > 0;
  }
}
