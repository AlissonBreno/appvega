import { Injectable } from '@nestjs/common';
import {
  type BatchResponse,
  type CreateBatchBody,
  type Day,
  type DayMark,
  daysBetween,
  type Entry,
  type Macros,
  MAX_DAY_MARKS_DAYS,
  newId,
  round1,
  scalePer100,
  sumMacros,
} from '@vega/domain';
import { GoalsRepository } from '../account/goals.repository.js';
import { FoodsRepository } from '../catalog/foods.repository.js';
import { ApiException } from '../common/api-exception.js';
import { isUniqueViolation } from '../common/prisma-errors.js';
import { BatchesRepository } from './batches.repository.js';
import { EntriesRepository, type NewEntry, per100Of, toDate } from './entries.repository.js';
import { MealsRepository } from './meals.repository.js';

/** Resultado da confirmação: `created` distingue o 201 (novo) do 200 (reenvio). */
export interface BatchResult {
  created: boolean;
  body: BatchResponse;
}

const batchConflict = () =>
  new ApiException('CONFLICT', 'Este identificador de lote já foi usado', {
    id: 'Identificador já usado',
  });

const entryNotFound = () => new ApiException('NOT_FOUND', 'Registro não encontrado');

@Injectable()
export class DaysService {
  constructor(
    private readonly meals: MealsRepository,
    private readonly batches: BatchesRepository,
    private readonly entries: EntriesRepository,
    private readonly foods: FoodsRepository,
    private readonly goals: GoalsRepository,
  ) {}

  async getMarks(userId: string, from: string, to: string): Promise<DayMark[]> {
    if (from > to) {
      throw new ApiException('UNPROCESSABLE', 'Data inicial deve ser anterior ou igual à final', {
        from: 'Deve ser anterior ou igual à data final',
      });
    }
    if (daysBetween(from, to) + 1 > MAX_DAY_MARKS_DAYS) {
      throw new ApiException('UNPROCESSABLE', `Intervalo máximo é de ${MAX_DAY_MARKS_DAYS} dias`, {
        to: `Intervalo excede ${MAX_DAY_MARKS_DAYS} dias`,
      });
    }

    const [totals, goals] = await Promise.all([
      this.entries.sumKcalByDay(userId, from, to),
      this.goals.listKcalByEffectiveFrom(userId),
    ]);

    let goalIndex = 0;
    return totals.map((row) => {
      while (goalIndex + 1 < goals.length && goals[goalIndex + 1]!.effectiveFrom <= row.date) {
        goalIndex++;
      }
      return {
        date: row.date,
        kcal: row.kcal,
        goalKcal: goals[goalIndex]!.kcal,
      };
    });
  }

  /** O dia (`YYYY-MM-DD`) vem sempre do cliente; nunca é derivado do relógio do servidor. */
  async getDay(userId: string, date: string): Promise<Day> {
    const [meals, entries, goals] = await Promise.all([
      this.meals.listForDay(userId, toDate(date)),
      this.entries.listByDay(userId, date),
      this.goals.currentAt(userId, date),
    ]);
    const byMeal = new Map<string, Entry[]>();
    for (const e of entries) byMeal.set(e.mealId, [...(byMeal.get(e.mealId) ?? []), e]);
    return {
      date,
      goals,
      totals: sumMacros(entries),
      meals: meals.map((m) => ({ ...m, entries: byMeal.get(m.id) ?? [] })),
    };
  }

  /**
   * Confirma um lote de forma atômica e idempotente. O `id` do lote (gerado pelo cliente) é a
   * chave de idempotência: se já existe para o usuário, devolve os registros gravados (200),
   * mesmo que o corpo ou a data do reenvio sejam diferentes; se é de outro usuário, 409.
   * Dois envios simultâneos do mesmo lote novo: o segundo esbarra na PK de `batches` (a
   * transação inteira é desfeita) e é respondido como reenvio.
   */
  async confirmBatch(userId: string, date: string, body: CreateBatchBody): Promise<BatchResult> {
    try {
      return await this.batches.transaction(async (db) => {
        const existing = await this.replay(userId, body.id, db);
        if (existing) return existing;

        const meal = await this.meals.findOwned(userId, body.mealId, db);
        if (!meal || meal.archivedAt) {
          throw new ApiException('UNPROCESSABLE', 'Refeição indisponível para registro', {
            mealId: 'Refeição não encontrada ou arquivada',
          });
        }

        const ids = [...new Set(body.items.map((i) => i.foodId))];
        const foods = new Map(
          (await this.foods.findManyVisible(userId, ids, db)).map((f) => [f.id, f]),
        );
        const fields: Record<string, string> = {};
        body.items.forEach((item, index) => {
          if (!foods.has(item.foodId)) fields[`items.${index}.foodId`] = 'Alimento indisponível';
        });
        if (Object.keys(fields).length > 0) {
          throw new ApiException('UNPROCESSABLE', 'Há alimentos indisponíveis no lote', fields);
        }

        const newEntries: NewEntry[] = body.items.map((item) => {
          const food = foods.get(item.foodId)!;
          const per100: Macros = {
            kcal: food.kcal.toNumber(),
            carbG: food.carbG.toNumber(),
            proteinG: food.proteinG.toNumber(),
            fatG: food.fatG.toNumber(),
          };
          const grams = round1(item.grams);
          return {
            id: newId(),
            foodId: food.id,
            grams,
            foodName: food.name,
            foodEmoji: food.emoji,
            per100,
            portion: scalePer100(per100, grams),
          };
        });

        const batch = { id: body.id, userId, mealId: meal.id, date: toDate(date) };
        await this.batches.create(batch, db);
        await this.entries.createMany(batch, newEntries, db);
        return {
          created: true,
          body: { batchId: body.id, entries: await this.entries.listByBatch(body.id, db) },
        };
      });
    } catch (e) {
      if (!isUniqueViolation(e)) throw e;
      // Corrida com outro envio do mesmo id, que já foi confirmado.
      const existing = await this.replay(userId, body.id);
      if (existing) return existing;
      throw e;
    }
  }

  /** Edita os gramas recalculando a partir do `per100` congelado, nunca do alimento atual. */
  async patchEntry(userId: string, id: string, grams: number): Promise<Entry> {
    const row = await this.entries.findOwned(userId, id);
    if (!row) throw entryNotFound();
    const rounded = round1(grams);
    const updated = await this.entries.updatePortion(
      userId,
      row.id,
      rounded,
      scalePer100(per100Of(row), rounded),
    );
    if (!updated) throw entryNotFound();
    return updated;
  }

  async deleteEntry(userId: string, id: string): Promise<void> {
    if (!(await this.entries.deleteOwned(userId, id))) throw entryNotFound();
  }

  /** Reenvio: os registros do lote se é do usuário; 409 se é de outro; `null` se não existe. */
  private async replay(
    userId: string,
    batchId: string,
    db?: Parameters<BatchesRepository['findById']>[1],
  ): Promise<BatchResult | null> {
    const batch = await this.batches.findById(batchId, db);
    if (!batch) return null;
    if (batch.userId !== userId) throw batchConflict();
    return {
      created: false,
      body: { batchId, entries: await this.entries.listByBatch(batchId, db) },
    };
  }
}
