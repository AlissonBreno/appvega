import { addDays } from '@vega/domain';

/** Data real no formato AAAA-MM-DD? (ex.: `2026-02-30` não é.) */
export const isIsoDay = (value: string): boolean =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) && addDays(value, 0) === value;

const asUtc = (day: string): Date => new Date(`${day}T00:00:00Z`);

const long = new Intl.DateTimeFormat('pt-BR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
});

const INITIALS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'] as const;

/** `'2026-11-30'` → `'Segunda-feira, 30 de novembro'` */
export const longDate = (day: string): string => {
  const text = long.format(asUtc(day));
  return text.charAt(0).toUpperCase() + text.slice(1);
};

/** `'2026-11-30'` → `'S'` (`D S T Q Q S S`) */
export const weekdayInitial = (day: string): string => INITIALS[asUtc(day).getUTCDay()]!;

/** Janela de sete dias centrada no dia escolhido: três antes, o próprio e três depois. */
export const weekDaysAround = (day: string): string[] =>
  Array.from({ length: 7 }, (_, index) => addDays(day, index - 3));

/** Link para a Home num dia. */
export const dayHref = (day: string): string => `/?d=${day}`;

const monthYear = new Intl.DateTimeFormat('pt-BR', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

export type CalendarCell = {
  day: string;
  dayNumber: number;
  inMonth: boolean;
  longLabel: string;
};

/** `'2026-11'` → `'Novembro de 2026'` */
export const monthYearLabel = (yearMonth: string): string => {
  const text = monthYear.format(asUtc(`${yearMonth}-01`));
  return text.charAt(0).toUpperCase() + text.slice(1);
};

/** `shiftMonth('2026-12', 1)` → `'2027-01'` */
export const shiftMonth = (yearMonth: string, delta: number): string => {
  const year = Number(yearMonth.slice(0, 4));
  const month = Number(yearMonth.slice(5, 7));
  const shifted = new Date(Date.UTC(year, month - 1 + delta, 1));
  return `${String(shifted.getUTCFullYear()).padStart(4, '0')}-${String(
    shifted.getUTCMonth() + 1,
  ).padStart(2, '0')}`;
};

/** Grade do mês, domingo → sábado, com 28, 35 ou 42 células. */
export const monthGridDays = (yearMonth: string): CalendarCell[] => {
  const firstDay = `${yearMonth}-01`;
  const nextFirst = `${shiftMonth(yearMonth, 1)}-01`;
  const monthLength = Math.round(
    (asUtc(nextFirst).getTime() - asUtc(firstDay).getTime()) / 86_400_000,
  );
  const offset = asUtc(firstDay).getUTCDay();
  const total = Math.ceil((offset + monthLength) / 7) * 7;
  return Array.from({ length: total }, (_, index) => {
    const day = addDays(firstDay, index - offset);
    return {
      day,
      dayNumber: Number(day.slice(8, 10)),
      inMonth: day.startsWith(`${yearMonth}-`),
      longLabel: longDate(day),
    };
  });
};
