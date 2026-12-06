import { describe, expect, it } from 'vitest';
import { addDays, daysBetween, isoDaySchema, todayLocal, weekOf } from './dates.js';
import { parseDecimalBR, round1 } from './decimal.js';
import { scalePer100 } from './portion.js';
import { sumMacros } from './totals.js';
import { macroKcal, DEFAULT_GOALS, goalsMacroWarning, proteinPerKg } from './goals.js';
import { dayProgress } from './day-progress.js';
import { foodPlausibilityWarning } from './plausibility.js';
import { newId } from './ids.js';
import { DEFAULT_MEALS, MAX_ACTIVE_MEALS } from './meals.js';

describe('ids', () => {
  it('gera uuid v7 únicos', () => {
    expect(newId()).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    expect(newId()).not.toBe(newId());
  });
});

describe('datas', () => {
  it('todayLocal usa a data local', () => {
    expect(todayLocal(new Date(2026, 10, 30, 23, 30))).toBe('2026-11-30');
  });
  it('addDays vira o ano', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });
  it('daysBetween conta dias de calendário', () => {
    expect(daysBetween('2026-11-24', '2026-12-01')).toBe(7);
    expect(daysBetween('2026-12-01', '2026-12-01')).toBe(0);
    expect(daysBetween('2026-12-02', '2026-12-01')).toBe(-1);
  });
  it('weekOf começa na segunda e vai até domingo', () => {
    const w = weekOf('2026-11-30');
    expect(w[0]).toBe('2026-11-30');
    expect(w).toHaveLength(7);
    expect(w[6]).toBe('2026-12-06');
    expect(weekOf('2026-12-06')[0]).toBe('2026-11-30');
  });
  it('isoDaySchema rejeita data inexistente', () => {
    expect(isoDaySchema.safeParse('2026-02-30').success).toBe(false);
    expect(isoDaySchema.safeParse('2026-2-3').success).toBe(false);
    expect(isoDaySchema.safeParse('2026-11-30').success).toBe(true);
  });
});

describe('decimais', () => {
  it.each([
    ['150,5', 150.5],
    ['150.5', 150.5],
    [' 72,40 ', 72.4],
    ['1.234,5', 1234.5],
    ['', null],
    ['abc', null],
    ['1,2,3', null],
  ])('parseDecimalBR(%j)', (input, out) => {
    expect(parseDecimalBR(input)).toBe(out);
  });
  it('round1 é robusto a ponto flutuante', () => {
    expect(round1(0.1 + 0.2)).toBe(0.3);
    expect(round1(1.05)).toBe(1.1);
    expect(round1(157.6)).toBe(157.6);
  });
});

describe('porção', () => {
  it('scalePer100', () => {
    expect(scalePer100({ kcal: 394, carbG: 66.6, proteinG: 13.9, fatG: 8.5 }, 40)).toEqual({
      kcal: 157.6,
      carbG: 26.6,
      proteinG: 5.6,
      fatG: 3.4,
    });
  });
});

describe('totais e metas', () => {
  it('sumMacros', () => {
    expect(sumMacros([])).toEqual({ kcal: 0, carbG: 0, proteinG: 0, fatG: 0 });
    const m = { kcal: 0.1, carbG: 0.1, proteinG: 0.1, fatG: 0.1 };
    expect(sumMacros([m, { kcal: 0.2, carbG: 0.2, proteinG: 0.2, fatG: 0.2 }])).toEqual({
      kcal: 0.3,
      carbG: 0.3,
      proteinG: 0.3,
      fatG: 0.3,
    });
  });
  it('macroKcal e aviso de metas', () => {
    expect(macroKcal(250, 100, 67)).toBe(2003);
    expect(goalsMacroWarning(DEFAULT_GOALS)).toBeNull();
    const w = goalsMacroWarning({ ...DEFAULT_GOALS, kcal: 2200 });
    expect(w).not.toBeNull();
    expect(w!.diffPct).toBeGreaterThan(5);
    expect(w!.macroKcal).toBe(2003);
  });
  it('goalsMacroWarning usa a kcal da meta como base (limite de 5%)', () => {
    const w = goalsMacroWarning({ ...DEFAULT_GOALS, kcal: 2110 });
    expect(w).not.toBeNull();
    expect(w!.diffPct).toBeCloseTo(5.07, 1);
    expect(w!.macroKcal).toBe(2003);
    expect(goalsMacroWarning({ ...DEFAULT_GOALS, kcal: 2100 })).toBeNull();
    expect(goalsMacroWarning({ ...DEFAULT_GOALS, kcal: 0 })).toEqual({
      macroKcal: 2003,
      diffPct: 100,
    });
    expect(goalsMacroWarning({ kcal: 0, carbG: 0, proteinG: 0, fatG: 0 })).toBeNull();
  });
  it('proteinPerKg', () => {
    expect(proteinPerKg(100, 80)).toBe(1.3);
    expect(proteinPerKg(100, null)).toBeNull();
    expect(proteinPerKg(100, 0)).toBeNull();
  });
});

describe('plausibilidade', () => {
  it('detecta kcal divergente', () => {
    expect(foodPlausibilityWarning({ kcal: 139, carbG: 68, proteinG: 8, fatG: 19 })).toBe(true);
    expect(foodPlausibilityWarning({ kcal: 394, carbG: 66.6, proteinG: 13.9, fatG: 8.5 })).toBe(
      false,
    );
    expect(foodPlausibilityWarning({ kcal: 0, carbG: 0, proteinG: 0, fatG: 0 })).toBe(false);
  });
});

describe('refeições', () => {
  it('constantes', () => {
    expect(MAX_ACTIVE_MEALS).toBe(10);
    expect(DEFAULT_MEALS).toHaveLength(4);
    expect(DEFAULT_MEALS).toEqual([
      { name: 'Café da manhã', emoji: '☕' },
      { name: 'Almoço', emoji: '🍽️' },
      { name: 'Café da tarde', emoji: '🥪' },
      { name: 'Jantar', emoji: '🌙' },
    ]);
  });
});

describe('dayProgress', () => {
  it('sem alimentos devolve none', () => {
    expect(dayProgress({ kcal: 0, goalKcal: 2000, hasEntries: false })).toBe('none');
    expect(dayProgress({ kcal: 0, goalKcal: 0, hasEntries: false })).toBe('none');
    expect(dayProgress({ kcal: 2000, goalKcal: 2000, hasEntries: false })).toBe('none');
  });

  it('limite de 90% sem depender de ponto flutuante e sem teto', () => {
    expect(dayProgress({ kcal: 0, goalKcal: 2000, hasEntries: true })).toBe('in_progress');
    expect(dayProgress({ kcal: 1799.9, goalKcal: 2000, hasEntries: true })).toBe('in_progress');
    expect(dayProgress({ kcal: 1800, goalKcal: 2000, hasEntries: true })).toBe('on_track');
    expect(dayProgress({ kcal: 2000, goalKcal: 2000, hasEntries: true })).toBe('on_track');
    expect(dayProgress({ kcal: 3500, goalKcal: 2000, hasEntries: true })).toBe('on_track');

    // 7 * 0.9 em IEEE 754 é 6.300000000000001; com inteiros (6.3 * 10 >= 7 * 9), 6.3 fica no caminho.
    expect(dayProgress({ kcal: 6.2, goalKcal: 7, hasEntries: true })).toBe('in_progress');
    expect(dayProgress({ kcal: 6.3, goalKcal: 7, hasEntries: true })).toBe('on_track');
    expect(dayProgress({ kcal: 1799, goalKcal: 1999, hasEntries: true })).toBe('in_progress');
    expect(dayProgress({ kcal: 1799.1, goalKcal: 1999, hasEntries: true })).toBe('on_track');
  });

  it('meta zero nunca fica no caminho', () => {
    expect(dayProgress({ kcal: 0, goalKcal: 0, hasEntries: true })).toBe('in_progress');
    expect(dayProgress({ kcal: 2500, goalKcal: 0, hasEntries: true })).toBe('in_progress');
  });
});
