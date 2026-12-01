import { describe, expect, it } from 'vitest';
import { formatGrams, formatKcal, formatPercent } from './format';

describe('format (pt-BR)', () => {
  it('kcal sem casas decimais e com separador de milhar', () => {
    expect(formatKcal(1108.4)).toBe('1.108 kcal');
  });

  it('gramas com até 1 casa, vírgula decimal', () => {
    expect(formatGrams(26.6)).toBe('26,6 g');
    expect(formatGrams(40)).toBe('40 g');
  });

  it('percentual sem casas', () => {
    expect(formatPercent(55.4)).toBe('55%');
  });
});
