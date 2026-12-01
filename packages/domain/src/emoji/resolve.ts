import { TACO_CATEGORY_EMOJI } from './categories.js';
import { normalizeText } from './normalize.js';
import { EMOJI_RULES } from './rules.js';

const DEFAULT_EMOJI = '🍽️';

/** Regras ordenadas da mais longa para a mais curta: a primeira que casar vence. */
const RULES_BY_LENGTH = [...EMOJI_RULES].sort((a, b) => b.keyword.length - a.keyword.length);

function matchesWord(text: string, keyword: string): boolean {
  let from = 0;
  for (;;) {
    const i = text.indexOf(keyword, from);
    if (i === -1) return false;
    if (i === 0 || !/[a-z0-9]/.test(text[i - 1] ?? '')) return true;
    from = i + 1;
  }
}

export function resolveEmoji(name: string, category?: string | null): string {
  const text = normalizeText(name);
  for (const rule of RULES_BY_LENGTH) {
    if (matchesWord(text, rule.keyword)) return rule.emoji;
  }
  if (category) {
    const byCategory = TACO_CATEGORY_EMOJI[category];
    if (byCategory) return byCategory;
  }
  return DEFAULT_EMOJI;
}
