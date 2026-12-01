import { Injectable } from '@nestjs/common';
import { MAX_ACTIVE_MEALS, type CreateMealBody, type Meal, type PatchMealBody } from '@vega/domain';
import { Prisma } from '@prisma/client';
import { ApiException } from '../common/api-exception.js';
import { MealsRepository } from './meals.repository.js';

const nameConflict = () =>
  new ApiException('CONFLICT', 'Já existe uma refeição ativa com esse nome', {
    name: 'Nome já usado',
  });

const limitReached = () =>
  new ApiException('UNPROCESSABLE', `Limite de ${MAX_ACTIVE_MEALS} refeições ativas atingido`);

/** Violação do índice único parcial (nome ativo por usuário, sem diferenciar caixa). */
const isUniqueViolation = (e: unknown): boolean => {
  if (e instanceof Prisma.PrismaClientKnownRequestError) {
    if (e.code === 'P2002') return true;
    if (e.code === 'P2010') return (e.meta as { code?: string } | undefined)?.code === '23505';
  }
  return false;
};

@Injectable()
export class MealsService {
  constructor(private readonly meals: MealsRepository) {}

  list(userId: string, archived: boolean): Promise<Meal[]> {
    return this.meals.list(userId, archived);
  }

  create(userId: string, body: CreateMealBody): Promise<Meal> {
    return this.run(() =>
      this.meals.transaction(userId, async (db) => {
        if ((await this.meals.countActive(userId, db)) >= MAX_ACTIVE_MEALS) throw limitReached();
        const position = await this.meals.nextPosition(userId, db);
        return this.meals.create(userId, { ...body, position }, db);
      }),
    );
  }

  patch(userId: string, id: string, body: PatchMealBody): Promise<Meal> {
    return this.run(() =>
      this.meals.transaction(userId, async (db) => {
        const meal = await this.owned(userId, id, db);
        const data: PatchMealBody = {};
        if (body.name !== undefined) data.name = body.name;
        if (body.emoji !== undefined) data.emoji = body.emoji;
        if (Object.keys(data).length === 0) return (await this.meals.update(meal.id, {}, db));
        return this.meals.update(meal.id, data, db);
      }),
    );
  }

  archive(userId: string, id: string): Promise<Meal> {
    return this.meals.transaction(userId, async (db) => {
      const meal = await this.owned(userId, id, db);
      if (meal.archivedAt) return this.meals.update(id, {}, db);
      if ((await this.meals.countActive(userId, db)) <= 1) {
        throw new ApiException('UNPROCESSABLE', 'Pelo menos uma refeição precisa ficar ativa');
      }
      return this.meals.update(id, { archivedAt: new Date() }, db);
    });
  }

  restore(userId: string, id: string): Promise<Meal> {
    return this.run(() =>
      this.meals.transaction(userId, async (db) => {
        const meal = await this.owned(userId, id, db);
        if (!meal.archivedAt) return this.meals.update(id, {}, db);
        if ((await this.meals.countActive(userId, db)) >= MAX_ACTIVE_MEALS) throw limitReached();
        const position = await this.meals.nextPosition(userId, db);
        return this.meals.update(id, { archivedAt: null, position }, db);
      }),
    );
  }

  /** `ids` precisa ser exatamente o conjunto das refeições ativas (sem faltas, extras ou repetidas). */
  reorder(userId: string, ids: string[]): Promise<Meal[]> {
    return this.meals.transaction(userId, async (db) => {
      const active = await this.meals.activeIds(userId, db);
      const given = new Set(ids);
      if (
        given.size !== ids.length ||
        ids.length !== active.length ||
        !active.every((id) => given.has(id))
      ) {
        throw new ApiException(
          'VALIDATION',
          'A lista precisa conter exatamente as refeições ativas, sem repetição',
          { ids: 'Lista diferente das refeições ativas' },
        );
      }
      for (const [position, id] of ids.entries()) await this.meals.update(id, { position }, db);
      return this.meals.list(userId, false, db);
    });
  }

  private async owned(userId: string, id: string, db: Parameters<MealsRepository['findOwned']>[2]) {
    const meal = await this.meals.findOwned(userId, id, db);
    if (!meal) throw new ApiException('NOT_FOUND', 'Refeição não encontrada');
    return meal;
  }

  private async run<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (e) {
      if (isUniqueViolation(e)) throw nameConflict();
      throw e;
    }
  }
}
