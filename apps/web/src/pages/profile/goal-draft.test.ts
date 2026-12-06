import { describe, expect, it } from 'vitest';
import { gramsPerKg, legendKcal, stepGoal } from './goal-draft';

describe('legendas das metas', () => {
  it('repete o protótipo: 220/150/75 g com 75 kg', () => {
    expect(gramsPerKg('220', 75)).toBe('2.9');
    expect(gramsPerKg('150', 75)).toBe('2');
    expect(gramsPerKg('75', 75)).toBe('1');
    expect(legendKcal('220', 'carbG')).toBe('880');
    expect(legendKcal('150', 'proteinG')).toBe('600');
    expect(legendKcal('75', 'fatG')).toBe('675');
    expect(legendKcal('2200', 'kcal')).toBeNull();
  });

  it('sem peso não inventa g/kg', () => {
    expect(gramsPerKg('150', null)).toBeNull();
    expect(gramsPerKg('150', 0)).toBeNull();
  });

  it('o passo não desce de zero e a gordura anda de 5', () => {
    expect(stepGoal('2200', -10)).toBe('2190');
    expect(stepGoal('0', -10)).toBe('0');
    expect(stepGoal('75', 5)).toBe('80');
    expect(stepGoal('67,5', 5)).toBe('72,5');
  });
});
