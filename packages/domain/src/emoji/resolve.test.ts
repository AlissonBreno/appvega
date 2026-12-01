import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { isEmojiAllowed } from './allowed.js';
import { TACO_CATEGORY_EMOJI } from './categories.js';
import { normalizeText } from './normalize.js';
import { resolveEmoji } from './resolve.js';
import { EMOJI_RULES } from './rules.js';

function csvCategoryNames(): string[] {
  const path = fileURLToPath(new URL('../../../../data/taco/categories.csv', import.meta.url));
  const [, ...lines] = readFileSync(path, 'utf8').split(/\r?\n/);
  return lines
    .filter((l) => l.length > 0)
    .map((l) => l.slice(l.indexOf(',') + 1).replace(/^"(.*)"$/, '$1'));
}

describe('normalizeText', () => {
  it('minúsculas, sem acento, espaços colapsados', () => {
    expect(normalizeText('  Pão   de  Açúcar ')).toBe('pao de acucar');
  });
});

describe('resolveEmoji', () => {
  it('palavra-chave', () => {
    expect(resolveEmoji('Arroz, integral, cozido')).toBe('🍚');
    expect(resolveEmoji('Feijao carioca')).toBe('🫘');
  });
  it('a regra mais longa vence', () => {
    expect(resolveEmoji('Pão de queijo')).toBe('🧀');
    expect(resolveEmoji('Pão francês')).toBe('🍞');
  });
  it('exige fronteira de palavra dos dois lados', () => {
    expect(resolveEmoji('Carneiro')).toBe('🍽️');
    expect(resolveEmoji('Carneiro', 'Frutas e derivados')).toBe('🍎');
    expect(resolveEmoji('Cafeína')).toBe('🍽️');
    expect(resolveEmoji('Maçaroca')).toBe('🍽️');
  });
  it('aceita plural e acentos', () => {
    expect(resolveEmoji('Ovos cozidos')).toBe('🥚');
    expect(resolveEmoji('Pães')).toBe('🍞');
    expect(resolveEmoji('Maçã')).toBe('🍎');
    expect(resolveEmoji('Maçãs')).toBe('🍎');
  });
  it('a regra mais longa vence entre várias palavras', () => {
    expect(resolveEmoji('Café com leite')).toBe('🥛');
  });
  it('regras de coco, camarão, doce de leite, canjica e bolo', () => {
    expect(resolveEmoji('Leite, de coco', 'Leite e derivados')).toBe('🥥');
    expect(resolveEmoji('Coco, cru', 'Nozes e sementes')).toBe('🥥');
    expect(resolveEmoji('Camarão, cozido')).toBe('🦐');
    expect(resolveEmoji('Doce, de leite', 'Produtos açucarados')).toBe('🍮');
    expect(resolveEmoji('Canjica, com leite integral')).toBe('🌽');
    expect(resolveEmoji('Bolo, pronto, coco')).toBe('🍰');
  });
  it('categoria pelo nome exato', () => {
    expect(resolveEmoji('Xyz', 'Frutas e derivados')).toBe('🍎');
  });
  it('padrão', () => {
    expect(resolveEmoji('Xyz')).toBe('🍽️');
    expect(resolveEmoji('Xyz', 'Categoria inexistente')).toBe('🍽️');
    expect(resolveEmoji('Xyz', null)).toBe('🍽️');
  });
});

describe('TACO_CATEGORY_EMOJI', () => {
  it('cobre exatamente as 15 categorias do CSV', () => {
    const names = csvCategoryNames();
    expect(names).toHaveLength(15);
    expect(Object.keys(TACO_CATEGORY_EMOJI).sort()).toEqual([...names].sort());
  });
});

describe('emojis permitidos', () => {
  it('todo emoji de regras e categorias passa em isEmojiAllowed', () => {
    const all = [...EMOJI_RULES.map((r) => r.emoji), ...Object.values(TACO_CATEGORY_EMOJI)];
    for (const e of all) expect(isEmojiAllowed(e), e).toBe(true);
  });
});
