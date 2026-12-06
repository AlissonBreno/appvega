import { Injectable } from '@nestjs/common';
import { type Meal, MealSchema, newId } from '@vega/domain';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';

/** Cliente do Prisma ou a transação em curso. */
export type Db = Prisma.TransactionClient;

interface MealRow {
  id: string;
  name: string;
  emoji: string;
  position: number;
  archivedAt: Date | null;
}

export const toMeal = (row: MealRow): Meal =>
  MealSchema.parse({
    id: row.id,
    name: row.name,
    emoji: row.emoji,
    position: row.position,
    archived: row.archivedAt !== null,
  });

@Injectable()
export class MealsRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Executa `fn` numa transação que serializa as mudanças nas refeições do usuário com um
   * advisory lock (liberado no COMMIT), para que limite, posições e nomes únicos não sofram
   * corrida entre requisições paralelas.
   */
  transaction<T>(userId: string, fn: (db: Db) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(async (db) => {
      const key = `meals:${userId}`;
      await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
      return fn(db);
    });
  }

  async list(userId: string, archived: boolean, db: Db = this.prisma): Promise<Meal[]> {
    const rows = await db.meal.findMany({
      where: { userId, archivedAt: archived ? { not: null } : null },
      orderBy: archived ? [{ archivedAt: 'desc' }, { id: 'asc' }] : [{ position: 'asc' }, { id: 'asc' }],
    });
    return rows.map(toMeal);
  }

  /**
   * Refeições de um dia (§16 D1, sem vigência por data): todas as ativas mais as arquivadas
   * que têm registros do usuário nesse dia, por `position, name`.
   */
  async listForDay(userId: string, date: Date): Promise<Meal[]> {
    const rows = await this.prisma.meal.findMany({
      where: {
        userId,
        OR: [{ archivedAt: null }, { entries: { some: { userId, date } } }],
      },
      orderBy: [{ position: 'asc' }, { name: 'asc' }, { id: 'asc' }],
    });
    return rows.map(toMeal);
  }

  findOwned(userId: string, id: string, db: Db = this.prisma) {
    return db.meal.findFirst({ where: { id, userId } });
  }

  activeIds(userId: string, db: Db = this.prisma): Promise<string[]> {
    return db.meal
      .findMany({ where: { userId, archivedAt: null }, select: { id: true } })
      .then((rows) => rows.map((r) => r.id));
  }

  countActive(userId: string, db: Db = this.prisma): Promise<number> {
    return db.meal.count({ where: { userId, archivedAt: null } });
  }

  /** Próxima posição no fim da lista de ativas. */
  async nextPosition(userId: string, db: Db = this.prisma): Promise<number> {
    const agg = await db.meal.aggregate({
      where: { userId, archivedAt: null },
      _max: { position: true },
    });
    return (agg._max.position ?? -1) + 1;
  }

  async create(
    userId: string,
    data: { name: string; emoji: string; position: number },
    db: Db = this.prisma,
  ): Promise<Meal> {
    return toMeal(await db.meal.create({ data: { id: newId(), userId, ...data } }));
  }

  async update(
    id: string,
    data: { name?: string; emoji?: string; position?: number; archivedAt?: Date | null },
    db: Db = this.prisma,
  ): Promise<Meal> {
    return toMeal(await db.meal.update({ where: { id }, data }));
  }
}
