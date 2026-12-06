import { Injectable } from '@nestjs/common';
import { type FoodDetail, FoodDetailSchema, type FoodListItem, FoodListItemSchema, newId } from '@vega/domain';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';

/**
 * Limite de `word_similarity` da busca (operador `<%`). O padrão do Postgres (0,6) não
 * encontra "fejão" em "Feijão, ..." (≈ 0,44); 0,4 é validado pelos testes contra o Postgres
 * real (inclusive que "banana" não traz o feijão).
 */
export const SEARCH_WORD_SIMILARITY = 0.4;

/** Tamanho mínimo da busca (após normalizar) para consultar o catálogo. */
export const MIN_QUERY_LENGTH = 2;

/** Escapa `\`, `%` e `_` para uso literal num padrão `LIKE ... ESCAPE '\'`. */
export const escapeLike = (s: string): string => s.replace(/[\\%_]/g, (c) => `\\${c}`);

export interface FoodData {
  name: string;
  emoji: string;
  kcal: number;
  carbG: number;
  proteinG: number;
  fatG: number;
  fiberG: number | null;
  nutrients: Record<string, number>;
}

interface SearchRow {
  id: string;
  name: string;
  emoji: string;
  kcal: Prisma.Decimal;
  owner_id: string | null;
  is_favorite: boolean;
}

type FoodRow = Prisma.FoodGetPayload<object>;

const num = (d: Prisma.Decimal): number => d.toNumber();

/** Só os nutrientes numéricos (a TACO guarda `null` para "NA"). */
const numericNutrients = (raw: Prisma.JsonValue): Record<string, number> => {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw)) if (typeof v === 'number') out[k] = v;
  return out;
};

export const toFoodDetail = (row: FoodRow, userId: string, isFavorite: boolean): FoodDetail =>
  FoodDetailSchema.parse({
    id: row.id,
    name: row.name,
    emoji: row.emoji,
    kcal: num(row.kcal),
    isFavorite,
    isOwn: row.ownerId === userId,
    carbG: num(row.carbG),
    proteinG: num(row.proteinG),
    fatG: num(row.fatG),
    fiberG: row.fiberG === null ? null : num(row.fiberG),
    nutrients: numericNutrients(row.nutrients),
    source: row.source,
    category: row.category,
  });

const toListItem = (row: SearchRow, userId: string): FoodListItem =>
  FoodListItemSchema.parse({
    id: row.id,
    name: row.name,
    emoji: row.emoji,
    kcal: num(row.kcal),
    isFavorite: row.is_favorite,
    isOwn: row.owner_id === userId,
  });

@Injectable()
export class FoodsRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Busca sem acento e tolerante a erros de digitação (`word_similarity`, que usa o índice GIN)
   * ou por trecho (ILIKE), nos alimentos visíveis ao usuário. Favoritos primeiro.
   * `normalized` já vem de `normalizeText`; vazio só faz sentido com `favoritesOnly`.
   */
  search(
    userId: string,
    params: { normalized: string; favoritesOnly: boolean; limit: number },
  ): Promise<FoodListItem[]> {
    const { normalized: t, favoritesOnly, limit } = params;
    const name = Prisma.sql`public.immutable_unaccent(lower(f.name))`;
    const textFilter =
      t === ''
        ? Prisma.sql`TRUE`
        : Prisma.sql`(${t} <% ${name} OR ${name} ILIKE ${`%${escapeLike(t)}%`} ESCAPE '\\')`;
    const favFilter = favoritesOnly ? Prisma.sql`AND fav.food_id IS NOT NULL` : Prisma.empty;
    const bySimilarity = t === '' ? Prisma.empty : Prisma.sql`word_similarity(${t}, ${name}) DESC,`;

    return this.prisma.$transaction(async (db) => {
      await db.$executeRaw`SELECT set_config('pg_trgm.word_similarity_threshold', ${String(SEARCH_WORD_SIMILARITY)}, true)`;
      const rows = await db.$queryRaw<SearchRow[]>(Prisma.sql`
        SELECT f.id, f.name, f.emoji, f.kcal, f.owner_id,
               (fav.food_id IS NOT NULL) AS is_favorite
        FROM foods f
        LEFT JOIN favorites fav ON fav.food_id = f.id AND fav.user_id = ${userId}::uuid
        WHERE (f.owner_id IS NULL OR f.owner_id = ${userId}::uuid)
          AND f.deleted_at IS NULL
          AND ${textFilter}
          ${favFilter}
        ORDER BY is_favorite DESC, ${bySimilarity} f.name ASC
        LIMIT ${limit}
      `);
      return rows.map((r) => toListItem(r, userId));
    });
  }

  /** Alimento visível ao usuário (TACO ou próprio) e não excluído. */
  findVisible(userId: string, id: string): Promise<FoodRow | null> {
    return this.prisma.food.findFirst({
      where: { id, deletedAt: null, OR: [{ ownerId: null }, { ownerId: userId }] },
    });
  }

  /** Os alimentos de `ids` visíveis ao usuário e não excluídos, opcionalmente numa transação. */
  findManyVisible(
    userId: string,
    ids: string[],
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<FoodRow[]> {
    return db.food.findMany({
      where: { id: { in: ids }, deletedAt: null, OR: [{ ownerId: null }, { ownerId: userId }] },
    });
  }

  async create(userId: string, data: FoodData): Promise<FoodRow> {
    return this.prisma.food.create({
      data: { id: newId(), ownerId: userId, source: 'user', externalId: null, ...data },
    });
  }

  update(id: string, data: FoodData): Promise<FoodRow> {
    return this.prisma.food.update({ where: { id }, data });
  }

  /** Exclusão lógica; remove o alimento dos favoritos de todos na mesma transação. */
  async softDelete(id: string): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.favorite.deleteMany({ where: { foodId: id } }),
      this.prisma.food.update({ where: { id }, data: { deletedAt: new Date() } }),
    ]);
  }
}
