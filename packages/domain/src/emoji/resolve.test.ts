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

  it('tira capuccino e gelatina do sal da categoria', () => {
    expect(resolveEmoji('Capuccino, pó', 'Miscelâneas')).toBe('☕');
    expect(resolveEmoji('Gelatina, sabores variados, pó', 'Miscelâneas')).toBe('🍮');
  });

  it('distingue achocolatado, amendoim e chantilly do emoji da categoria', () => {
    expect(resolveEmoji('Achocolatado, pó', 'Produtos açucarados')).toBe('🍫');
    expect(resolveEmoji('Leite, de vaca, achocolatado', 'Leite e derivados')).toBe('🍫');
    expect(resolveEmoji('Amendoim, torrado, salgado', 'Leguminosas e derivados')).toBe('🥜');
    expect(resolveEmoji('Paçoca, amendoim', 'Leguminosas e derivados')).toBe('🍬');
    expect(resolveEmoji('Pé-de-moleque, amendoim', 'Leguminosas e derivados')).toBe('🍬');
    expect(resolveEmoji('Chantilly, spray, com gordura vegetal')).toBe('🍦');
  });

  it('a palavra do alimento vence, mesmo sem categoria', () => {
    expect(resolveEmoji('Abacaxi, cru')).toBe('🍍');
    expect(resolveEmoji('Manga, Palmer, crua')).toBe('🥭');
    expect(resolveEmoji('Cajá-Manga, cru')).toBe('🍋');
    expect(resolveEmoji('Alface, crespa, crua')).toBe('🥬');
    expect(resolveEmoji('Couve, manteiga, crua')).toBe('🥬');
    expect(resolveEmoji('Couve, manteiga, refogada')).toBe('🥬');
    expect(resolveEmoji('Couve-flor, crua')).toBe('🥦');
    expect(resolveEmoji('Alho-poró, cru')).toBe('🧅');
    expect(resolveEmoji('Alho, cru')).toBe('🧄');
    expect(resolveEmoji('Atum, fresco, cru')).toBe('🐟');
    expect(resolveEmoji('Salmão, sem pele, fresco, cru')).toBe('🍣');
    expect(resolveEmoji('Iogurte, natural')).toBe('🍦');
    expect(resolveEmoji('Iogurte, sabor morango')).toBe('🍦');
    expect(resolveEmoji('Iogurte, sabor abacaxi')).toBe('🍦');
    expect(resolveEmoji('Abóbora, moranga, crua')).toBe('🎃');
    expect(resolveEmoji('Batata, doce, cozida')).toBe('🍠');
    expect(resolveEmoji('Batata, inglesa, cozida')).toBe('🥔');
    expect(resolveEmoji('Pimentão, vermelho, cru')).toBe('🫑');
    expect(resolveEmoji('Berinjela, crua')).toBe('🍆');
    expect(resolveEmoji('Amêndoa, torrada, salgada')).toBe('🌰');
    expect(resolveEmoji('Azeitona, verde, conserva')).toBe('🫒');
    expect(resolveEmoji('Manteiga, com sal')).toBe('🧈');
  });

  it('o prato vence o ingrediente citado no nome', () => {
    expect(resolveEmoji('Bolo, pronto, chocolate')).toBe('🍰');
    expect(resolveEmoji('Bolo, pronto, milho')).toBe('🍰');
    expect(resolveEmoji('Biscoito, doce, recheado com chocolate')).toBe('🍪');
    expect(resolveEmoji('Pão, de soja')).toBe('🍞');
    expect(resolveEmoji('Pão, milho, forma')).toBe('🍞');
    expect(resolveEmoji('Pipoca, com óleo de soja, sem sal')).toBe('🍿');
    expect(resolveEmoji('Óleo, de milho')).toBe('🫒');
    expect(resolveEmoji('Tapioca, com manteiga')).toBe('🫓');
    expect(resolveEmoji('Queijo, petit suisse, morango')).toBe('🧀');
    expect(resolveEmoji('Caqui, chocolate, cru')).toBe('🍊');
    expect(resolveEmoji('Pastel, de queijo, frito')).toBe('🥟');
    expect(resolveEmoji('Empada de frango, pré-cozida, assada')).toBe('🥧');
    expect(resolveEmoji('Maionese, tradicional com ovos')).toBe('🥫');
    expect(resolveEmoji('Salpicão, de frango')).toBe('🥗');
    expect(resolveEmoji('Fruta-pão, crua')).toBe('🍈');
    expect(resolveEmoji('Porquinho, cru', 'Pescados e frutos do mar')).toBe('🐟');
    expect(resolveEmoji('Tucunaré, filé, congelado, cru')).toBe('🐟');
    expect(resolveEmoji('Ovo, de galinha, inteiro, cozido/10minutos')).toBe('🥚');
    expect(resolveEmoji('Ovo, de galinha, clara, cozida/10minutos')).toBe('🥚');
    expect(resolveEmoji('Cação, posta, crua')).toBe('🐟');
    expect(resolveEmoji('Cacau, cru')).toBe('🍫');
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

const EXCLUDED_TACO_IDS = new Set(['450', '457', '458', '591']);

const readCsvRecords = (path: string): string[][] => {
  const text = readFileSync(path, 'utf8').replace(/^\uFEFF/, '');
  const records: string[][] = [];
  let field = '';
  let row: string[] = [];
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else quoted = false;
      } else field += char;
    } else if (char === '"') quoted = true;
    else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i += 1;
      row.push(field);
      field = '';
      if (row.some((cell) => cell.length > 0)) records.push(row);
      row = [];
    } else field += char;
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    records.push(row);
  }
  return records;
};

const tacoFoods = (): { id: string; name: string; category: string }[] => {
  const root = fileURLToPath(new URL('../../../../data/taco/', import.meta.url));
  const categories = new Map(
    readCsvRecords(`${root}categories.csv`)
      .slice(1)
      .map((row) => [row[0], row[1]]),
  );
  return readCsvRecords(`${root}food.csv`)
    .slice(1)
    .filter((row) => !EXCLUDED_TACO_IDS.has(row[0]))
    .map((row) => ({
      id: row[0],
      name: row[2].trim(),
      category: categories.get(row[1]) ?? '',
    }));
};

describe('TACO', () => {
  it('cada alimento tem palavra-chave, emoji permitido e variedade', () => {
    const foods = tacoFoods();
    const unmatched = foods.filter((food) => resolveEmoji(food.name) === '🍽️').map((food) => food.name);
    expect(unmatched, unmatched.join('\n')).toEqual([]);

    const emojis = foods.map((food) => resolveEmoji(food.name, food.category));
    for (const emoji of emojis) expect(isEmojiAllowed(emoji), emoji).toBe(true);
    expect(new Set(emojis).size).toBeGreaterThanOrEqual(50);
  });

  it('emoji.csv é o resolvedor aplicado a cada alimento', () => {
    const root = fileURLToPath(new URL('../../../../data/taco/', import.meta.url));
    const sheet = new Map(
      readCsvRecords(`${root}emoji.csv`)
        .slice(1)
        .map((row) => [row[0], row[2]]),
    );
    const foods = tacoFoods();
    expect(sheet.size).toBe(foods.length);
    const drifted = foods
      .filter((food) => sheet.get(food.id) !== resolveEmoji(food.name, food.category))
      .map((food) => `${food.id} ${food.name}`);
    expect(drifted, drifted.join('\n')).toEqual([]);
  });
});
