import { TACO_CATEGORY_EMOJI } from './categories.js';
import { normalizeText } from './normalize.js';
import { EMOJI_RULES } from './rules.js';

/** Emoji de quando nada combina com o nome (também o padrão do cadastro de alimento). */
export const DEFAULT_EMOJI = '🍽️';

const escapeRegExp = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Regras da mais longa para a mais curta; fronteira de palavra dos dois lados, plural 's'/'es' opcional. */
const COMPILED_RULES = [...EMOJI_RULES]
  .sort((a, b) => b.keyword.length - a.keyword.length)
  .map((r) => ({
    emoji: r.emoji,
    re: new RegExp(`(?<![a-z0-9])${escapeRegExp(r.keyword)}(?:e?s)?(?![a-z0-9])`),
  }));

export function resolveEmoji(name: string, category?: string | null): string {
  // A TACO separa as palavras por vírgula ('Doce, de leite'): pontuação não deve quebrar regras de várias palavras.
  const text = normalizeText(name.replace(/[,;()]/g, ' '));
  for (const rule of COMPILED_RULES) {
    if (rule.re.test(text)) return rule.emoji;
  }
  if (category) {
    const byCategory = TACO_CATEGORY_EMOJI[category];
    if (byCategory) return byCategory;
  }
  return DEFAULT_EMOJI;
}
