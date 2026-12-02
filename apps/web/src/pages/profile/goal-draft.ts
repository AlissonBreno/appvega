export type GoalField = 'kcal' | 'carbG' | 'proteinG' | 'fatG';

export type GoalDraft = Record<GoalField, string>;

const FACTORS: Partial<Record<GoalField, number>> = {
  carbG: 4,
  proteinG: 4,
  fatG: 9,
};

export const GOAL_STEPS: Record<GoalField, number> = {
  kcal: 10,
  carbG: 10,
  proteinG: 10,
  fatG: 5,
};

const parseGoalValue = (text: string): number | null => {
  const normalized = text.trim().replace(',', '.');
  if (normalized === '' || normalized === '.' || normalized === '-') return null;
  const value = Number(normalized);
  return Number.isFinite(value) ? value : null;
};

/** ±step, nunca abaixo de zero. Inteiro fica sem casa; o resto vai a 1 casa com vírgula. */
export const stepGoal = (text: string, delta: number): string => {
  const next = Math.max(0, (parseGoalValue(text) ?? 0) + delta);
  const rounded = Number.isInteger(next) ? String(next) : String(Math.round(next * 10) / 10);
  return rounded.replace('.', ',');
};

/** `{ratio}` de `g/kg` (inteiro sem `.0`). `null` sem peso ou com o campo inválido. */
export const gramsPerKg = (gramsText: string, weightKg: number | null): string | null => {
  const grams = parseGoalValue(gramsText);
  if (grams === null || weightKg === null || weightKg <= 0) return null;
  const ratio = Math.round((grams / weightKg) * 10) / 10;
  return Number.isInteger(ratio) ? String(ratio) : ratio.toFixed(1);
};

/** kcal do macro (`4`/`4`/`9`), arredondada. Calorias não têm equivalente. */
export const legendKcal = (gramsText: string, field: GoalField): string | null => {
  const factor = FACTORS[field];
  const grams = parseGoalValue(gramsText);
  if (factor === undefined || grams === null) return null;
  return String(Math.round(grams * factor));
};
