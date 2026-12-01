import { round1 } from './decimal.js';
import type { Macros } from './portion.js';

export const DEFAULT_GOALS: Macros = { kcal: 2000, carbG: 250, proteinG: 100, fatG: 67 };

export const macroKcal = (carbG: number, proteinG: number, fatG: number): number =>
  round1(4 * carbG + 4 * proteinG + 9 * fatG);

/** Aviso quando a kcal da meta difere mais de 5% da kcal calculada pelos macros. */
export const goalsMacroWarning = (g: Macros): { macroKcal: number; diffPct: number } | null => {
  const calc = macroKcal(g.carbG, g.proteinG, g.fatG);
  if (calc === 0) return g.kcal === 0 ? null : { macroKcal: calc, diffPct: 100 };
  const diffPct = (Math.abs(g.kcal - calc) / calc) * 100;
  return diffPct > 5 ? { macroKcal: calc, diffPct: round1(diffPct) } : null;
};

export const proteinPerKg = (proteinG: number, weightKg: number | null): number | null =>
  weightKg === null || weightKg <= 0 ? null : round1(proteinG / weightKg);
