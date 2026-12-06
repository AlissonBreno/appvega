import { resolve } from 'node:path';
import { macroKcal } from '@vega/domain';
import { describe, expect, it } from 'vitest';
import { EXCLUDED_TACO_IDS, loadTacoFoods, parseTacoValue } from './parse.js';

const repoRoot = resolve(__dirname, '../../../../..');
const fixtures = resolve(__dirname, '../../../test/fixtures/taco-mini');

describe('parseTacoValue', () => {
  it('vazio, espaço e undefined viram null', () => {
    expect(parseTacoValue('')).toBeNull();
    expect(parseTacoValue(' ')).toBeNull();
    expect(parseTacoValue(undefined)).toBeNull();
  });

  it('converte número com ponto decimal', () => {
    expect(parseTacoValue('12.5')).toBe(12.5);
    expect(parseTacoValue('0')).toBe(0);
  });

  it('valor não numérico lança erro citando o valor', () => {
    expect(() => parseTacoValue('Tr')).toThrow(/Tr/);
  });
});

describe('loadTacoFoods', () => {
  it('lê os 593 alimentos reais (597 menos 4 sem valores), todos com kcal numérico', () => {
    const foods = loadTacoFoods(resolve(repoRoot, 'data/taco'));
    expect(foods).toHaveLength(593);
    for (const food of foods) expect(typeof food.kcal).toBe('number');
  });

  it('exclui os 4 alimentos sem valores na fonte e mantém os dois sais', () => {
    const foods = loadTacoFoods(resolve(repoRoot, 'data/taco'));
    const ids = new Set(foods.map((f) => f.externalId));
    expect([...EXCLUDED_TACO_IDS].sort()).toEqual(['450', '457', '458', '591']);
    for (const id of EXCLUDED_TACO_IDS) expect(ids.has(id)).toBe(false);
    expect(foods.filter((f) => f.name.startsWith('Sal,')).map((f) => f.kcal)).toEqual([0, 0]);
  });

  it('colapsa espaços repetidos no nome', () => {
    const foods = loadTacoFoods(resolve(repoRoot, 'data/taco'));
    expect(foods.find((f) => f.name === 'Salmão, filé, com pele, fresco, grelhado')).toBeDefined();
    expect(foods.every((f) => !/\s{2,}/.test(f.name))).toBe(true);
  });

  it('fixture: leite sem kcal recebe macroKcal; sal vazio recebe 0', () => {
    const foods = loadTacoFoods(fixtures);
    expect(foods).toHaveLength(5);
    const milk = foods.find((f) => f.name === 'Leite, de vaca, integral');
    expect(milk?.kcal).toBe(macroKcal(4.5, 3.2, 3.0));
    const salt = foods.find((f) => f.name === 'Sal, grosso');
    expect(salt).toMatchObject({ kcal: 0, carbG: 0, proteinG: 0, fatG: 0, fiberG: null });
    expect(salt?.nutrients.sodium).toBe(39943);
    expect(salt?.nutrients.calcium).toBeNull();
  });

  it('fixture: mapeia categoria pelo nome e colapsa o nome do feijão', () => {
    const foods = loadTacoFoods(fixtures);
    const beans = foods.find((f) => f.externalId === '561');
    expect(beans).toMatchObject({
      name: 'Feijão, carioca, cozido',
      category: 'Leguminosas e derivados',
      kcal: 76,
      carbG: 13.6,
      fiberG: 8.5,
    });
    expect(beans?.nutrients).not.toHaveProperty('kcal');
    expect(beans?.nutrients.kJ).toBe(320);
  });
});
