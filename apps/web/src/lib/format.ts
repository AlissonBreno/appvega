/**
 * Formatação pt-BR num único lugar (spec §9 "Dados e desempenho").
 * Os valores já chegam arredondados pela API/domain; aqui só se escolhe quantas casas mostrar.
 */
const kcalFormat = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
const gramsFormat = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
const nutrientFormat = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
const percentFormat = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });

/** `1108.4` → `'1.108'` (só o número, quando o rótulo `kcal` fica separado). */
export const formatKcalNumber = (value: number): string => kcalFormat.format(value);

/** `1108.4` → `'1.108 kcal'` */
export function formatKcal(value: number): string {
  return `${kcalFormat.format(value)} kcal`;
}

/** Com a casa decimal da fórmula (só o número, quando `kcal` fica separado): `315.2` → `'315,2'` */
export const formatKcalPreciseNumber = (value: number): string => gramsFormat.format(value);

/** Com a casa decimal da fórmula (prévia da edição): `315.2` → `'315,2 kcal'` */
export function formatKcalPrecise(value: number): string {
  return `${gramsFormat.format(value)} kcal`;
}

/** `26.6` → `'26,6 g'`; `40` → `'40 g'` */
export function formatGrams(value: number): string {
  return `${gramsFormat.format(value)} g`;
}

/** `55.4` → `'55%'` (recebe o percentual, não a fração) */
export function formatPercent(value: number): string {
  return `${percentFormat.format(value)}%`;
}

/** Micronutriente com até 2 casas: `0.024, 'mg'` → `'0,02 mg'`; `4, 'µg'` → `'4 µg'` */
export function formatNutrient(value: number, unit: string): string {
  return `${nutrientFormat.format(value)} ${unit}`;
}

/** Peso com até 1 casa: `72.4` → `'72,4 kg'` */
export function formatKg(value: number): string {
  return `${gramsFormat.format(value)} kg`;
}

/** Gramas por kg de peso, com até 1 casa: `1.3` → `'1,3 g/kg'` */
export function formatPerKg(value: number): string {
  return `${gramsFormat.format(value)} g/kg`;
}

const dayFormat = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC' });

/** Dia `AAAA-MM-DD` (já local) → `'30/11/2026'`, formatado em UTC para não mudar de dia. */
export function formatDay(day: string): string {
  return dayFormat.format(new Date(`${day}T00:00:00Z`));
}
