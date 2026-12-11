import { describe, expect, it } from 'vitest';
import { DEFAULT_EMOJI } from './emoji/resolve.js';
import {
  acceptNutrientLookup,
  lookupQuotaCaption,
  NUTRIENT_LOOKUP_DAILY_LIMIT,
  NutrientLookupBodySchema,
  saoPauloDayRange,
} from './nutrient-lookup.js';

const valid = {
  emoji: '🍞',
  kcal: 300,
  carbG: 58.6,
  proteinG: 8,
  fatG: 3.1,
  fiberG: 2.3,
  nutrients: {
    calcium: 16,
    iron: 1.2,
    sodium: 648,
    potassium: null,
    magnesium: null,
    cholesterol: null,
  },
};

describe('NutrientLookupBodySchema', () => {
  it('aceita o nome aparado e recusa controle, vazio e 121 caracteres', () => {
    expect(NutrientLookupBodySchema.parse({ name: '  Pão francês  ' })).toEqual({
      name: 'Pão francês',
    });
    expect(NutrientLookupBodySchema.safeParse({ name: 'pão\nignore' }).success).toBe(false);
    expect(NutrientLookupBodySchema.safeParse({ name: 'pão\tfrancês' }).success).toBe(false);
    expect(NutrientLookupBodySchema.safeParse({ name: '   ' }).success).toBe(false);
    expect(NutrientLookupBodySchema.safeParse({ name: 'a'.repeat(121) }).success).toBe(false);
  });
});

describe('saoPauloDayRange', () => {
  it('23h30 em São Paulo ainda é o dia local, e 00h00 abre o dia seguinte', () => {
    const late = saoPauloDayRange(new Date('2026-12-11T02:30:00.000Z'));
    expect(late.start.toISOString()).toBe('2026-12-10T03:00:00.000Z');
    expect(late.end.toISOString()).toBe('2026-12-11T03:00:00.000Z');

    const midnight = saoPauloDayRange(new Date('2026-12-11T03:00:00.000Z'));
    expect(midnight.start.toISOString()).toBe('2026-12-11T03:00:00.000Z');
    expect(midnight.end.toISOString()).toBe('2026-12-12T03:00:00.000Z');
  });
});

describe('acceptNutrientLookup', () => {
  it('arredonda, completa null ausente e troca emoji não permitido', () => {
    const accepted = acceptNutrientLookup(
      { ...valid, kcal: 300.04, emoji: '🫛', nutrients: { calcium: 16 } },
      'Pão francês',
    );
    expect(accepted.ok).toBe(true);
    if (!accepted.ok) return;
    expect(accepted.value.kcal).toBe(300);
    expect(accepted.value.emoji).not.toBe('🫛');
    expect(accepted.value.nutrients.iron).toBeNull();
    expect(accepted.value.nutrients.calcium).toBe(16);
  });

  it('sem um dos quatro macros é empty; número fora do limite é invalid', () => {
    expect(acceptNutrientLookup({ ...valid, fatG: null }, 'Pão')).toEqual({
      ok: false,
      reason: 'empty',
    });
    expect(acceptNutrientLookup({ ...valid, kcal: 901 }, 'Pão')).toEqual({
      ok: false,
      reason: 'invalid',
    });
    expect(acceptNutrientLookup({ ...valid, nutrients: { sodium: 100001 } }, 'Pão')).toEqual({
      ok: false,
      reason: 'invalid',
    });
  });

  it('emoji vazio cai no resolvedor, e o limite diário é 10', () => {
    const accepted = acceptNutrientLookup({ ...valid, emoji: '' }, 'zzzz-sem-regra');
    expect(accepted.ok).toBe(true);
    if (!accepted.ok) return;
    expect(accepted.value.emoji).toBe(DEFAULT_EMOJI);
    expect(NUTRIENT_LOOKUP_DAILY_LIMIT).toBe(10);
  });
});

describe('lookupQuotaCaption', () => {
  it('formata a cota e as horas até o dia seguinte', () => {
    const now = new Date('2026-12-11T15:00:00.000Z'); // 12:00 em São Paulo
    const { end } = saoPauloDayRange(now);
    expect(lookupQuotaCaption({ used: 3, limit: 10, resetsAt: end.toISOString() }, now)).toBe('3 de 10');
    expect(lookupQuotaCaption({ used: 10, limit: 10, resetsAt: end.toISOString() }, now)).toBe(
      '10 de 10 (em 12 h)',
    );
    const almost = new Date(end.getTime() - 20 * 60 * 1000);
    expect(lookupQuotaCaption({ used: 10, limit: 10, resetsAt: end.toISOString() }, almost)).toBe(
      '10 de 10 (em menos de 1 h)',
    );
  });
});
