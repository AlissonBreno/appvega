import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { resolveEmoji } from '@vega/domain';
import { stringify } from 'csv-stringify/sync';
import { readCsv, type TacoFood } from './parse.js';

export const EMOJI_FILE = 'emoji.csv';
const HEADER = ['taco_id', 'name', 'emoji'];

export const loadEmojiSheet = (dir: string): Map<string, string> =>
  new Map(readCsv(join(dir, EMOJI_FILE)).map((row) => [row.taco_id as string, row.emoji as string]));

/** Acrescenta ao emoji.csv os alimentos que ainda não têm linha; nunca altera as existentes. */
export const appendMissingEmoji = (dir: string, foods: TacoFood[]): TacoFood[] => {
  const file = join(dir, EMOJI_FILE);
  const exists = existsSync(file);
  const known = exists ? loadEmojiSheet(dir) : new Map<string, string>();
  const missing = foods.filter((food) => !known.has(food.externalId));
  if (!exists) writeFileSync(file, stringify([HEADER], { record_delimiter: '\n' }));
  if (missing.length > 0) {
    const current = readFileSync(file, 'utf8');
    const rows = missing.map((food) => [food.externalId, food.name, resolveEmoji(food.name, food.category)]);
    appendFileSync(
      file,
      (current.endsWith('\n') ? '' : '\n') + stringify(rows, { record_delimiter: '\n' }),
    );
  }
  return missing;
};
