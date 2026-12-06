import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { macroKcal, round1 } from '@vega/domain';
import { parse } from 'csv-parse/sync';

export interface TacoFood {
  externalId: string;
  category: string;
  name: string;
  kcal: number;
  carbG: number;
  proteinG: number;
  fatG: number;
  fiberG: number | null;
  /** Demais colunas numéricas da tabela, pelo nome da coluna do CSV; null quando vazias. */
  nutrients: Record<string, number | null>;
}

// Colunas que viram campos próprios; o restante vai para `nutrients`.
const MAPPED_COLUMNS = new Set(['foodId', 'kcal', 'protein', 'lipids', 'carbohydrates', 'dietaryFiber']);

/**
 * Alimentos da TACO ignorados: 450 (Iogurte, sabor abacaxi), 457 (Leite, de vaca, desnatado, UHT),
 * 458 (Leite, de vaca, integral) e 591 (Coco, verde, cru).
 * Valores ausentes na fonte; entrariam como 0 kcal.
 */
export const EXCLUDED_TACO_IDS: ReadonlySet<string> = new Set(['450', '457', '458', '591']);

export const parseTacoValue = (raw: string | undefined): number | null => {
  if (raw === undefined) return null;
  const text = raw.trim();
  if (text === '') return null;
  const value = Number(text);
  if (!/^-?\d+(\.\d+)?$/.test(text) || !Number.isFinite(value)) {
    throw new Error(`Valor numérico inválido na TACO: "${raw}"`);
  }
  return value;
};

export const readCsv = (file: string): Record<string, string>[] =>
  parse(readFileSync(file, 'utf8'), {
    columns: true,
    bom: true,
    skip_empty_lines: true,
    trim: true,
    relax_column_count: false,
  }) as Record<string, string>[];

const macroValue = (raw: string | undefined, line: string): number => {
  try {
    return round1(parseTacoValue(raw) ?? 0);
  } catch (error) {
    throw new Error(`${(error as Error).message} (${line})`, { cause: error });
  }
};

export const loadTacoFoods = (dir: string): TacoFood[] => {
  const categories = new Map(readCsv(join(dir, 'categories.csv')).map((row) => [row.id, row.name]));
  const nutrientsById = new Map(readCsv(join(dir, 'nutrients.csv')).map((row) => [row.foodId, row]));

  return readCsv(join(dir, 'food.csv'))
    .filter((row) => !EXCLUDED_TACO_IDS.has(row.id as string))
    .map((row) => {
    const line = `food.csv id=${row.id}`;
    const category = categories.get(row.categoryId);
    if (category === undefined) throw new Error(`Categoria ${row.categoryId} inexistente (${line})`);
    const source = nutrientsById.get(row.id) ?? {};

    const carbG = macroValue(source.carbohydrates, line);
    const proteinG = macroValue(source.protein, line);
    const fatG = macroValue(source.lipids, line);
    const fiber = macroValue(source.dietaryFiber, line);
    const kcalRaw = parseTacoValue(source.kcal);

    const nutrients: Record<string, number | null> = {};
    for (const [column, raw] of Object.entries(source)) {
      if (MAPPED_COLUMNS.has(column)) continue;
      try {
        nutrients[column] = parseTacoValue(raw);
      } catch (error) {
        throw new Error(`${(error as Error).message} (${line}, coluna ${column})`, { cause: error });
      }
    }

    return {
      externalId: row.id as string,
      category,
      name: (row.name as string).replace(/\s+/g, ' ').trim(),
      kcal: kcalRaw === null ? macroKcal(carbG, proteinG, fatG) : round1(kcalRaw),
      carbG,
      proteinG,
      fatG,
      fiberG: parseTacoValue(source.dietaryFiber) === null ? null : fiber,
      nutrients,
    };
  });
};
