import { round1 } from './decimal.js';

export type Macros = { kcal: number; carbG: number; proteinG: number; fatG: number };

export const PORTION_MIN_G = 1;
export const PORTION_MAX_G = 5000;
export const PORTION_SHORTCUTS_G = [50, 100, 150, 200, 250, 300];
export const PORTION_STEP_G = 10;

export const scalePer100 = (per100: Macros, grams: number): Macros => ({
  kcal: round1((per100.kcal * grams) / 100),
  carbG: round1((per100.carbG * grams) / 100),
  proteinG: round1((per100.proteinG * grams) / 100),
  fatG: round1((per100.fatG * grams) / 100),
});
