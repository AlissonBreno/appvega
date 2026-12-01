import { round1 } from './decimal.js';
import type { Macros } from './portion.js';

export const sumMacros = (items: Macros[]): Macros => {
  const total = { kcal: 0, carbG: 0, proteinG: 0, fatG: 0 };
  for (const i of items) {
    total.kcal += i.kcal;
    total.carbG += i.carbG;
    total.proteinG += i.proteinG;
    total.fatG += i.fatG;
  }
  return {
    kcal: round1(total.kcal),
    carbG: round1(total.carbG),
    proteinG: round1(total.proteinG),
    fatG: round1(total.fatG),
  };
};
