import { macroKcal } from './goals.js';
import type { Macros } from './portion.js';

/** Verdadeiro quando a kcal diverge mais de 20% do cálculo pelos macros. */
export const foodPlausibilityWarning = (per100: Macros): boolean => {
  const calc = macroKcal(per100.carbG, per100.proteinG, per100.fatG);
  if (calc === 0) return per100.kcal > 0;
  return Math.abs(per100.kcal - calc) / calc > 0.2;
};
