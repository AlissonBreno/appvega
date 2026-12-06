import { describe, expect, it } from 'vitest';
import {
  formatDay,
  formatGrams,
  formatKcal,
  formatKcalPrecise,
  formatKg,
  formatNutrient,
  formatPercent,
  formatPerKg,
} from './format';

describe('format (pt-BR)', () => {
  it('kcal sem casas decimais e com separador de milhar', () => {
    expect(formatKcal(1108.4)).toBe('1.108 kcal');
  });

  it('kcal da prévia com a casa decimal da fórmula', () => {
    expect(formatKcalPrecise(315.2)).toBe('315,2 kcal');
    expect(formatKcalPrecise(1108)).toBe('1.108 kcal');
  });

  it('gramas com até 1 casa, vírgula decimal', () => {
    expect(formatGrams(26.6)).toBe('26,6 g');
    expect(formatGrams(40)).toBe('40 g');
  });

  it('percentual sem casas', () => {
    expect(formatPercent(55.4)).toBe('55%');
  });

  it('micronutriente com até 2 casas e a unidade', () => {
    expect(formatNutrient(0.024, 'mg')).toBe('0,02 mg');
    expect(formatNutrient(1234.5, 'mg')).toBe('1.234,5 mg');
  });

  it('peso com até 1 casa: 72.4 → "72,4 kg"', () => {
    expect(formatKg(72.4)).toBe('72,4 kg');
    expect(formatKg(80)).toBe('80 kg');
  });

  it('gramas por kg com 1 casa: 1.25 já arredondado → "1,3 g/kg"', () => {
    expect(formatPerKg(1.3)).toBe('1,3 g/kg');
  });

  it('dia AAAA-MM-DD → "30/11/2026", sem depender do fuso', () => {
    expect(formatDay('2026-11-30')).toBe('30/11/2026');
  });
});
