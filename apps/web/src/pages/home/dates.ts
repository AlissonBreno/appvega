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
const short = new Intl.DateTimeFormat('pt-BR', { weekday: 'short', timeZone: 'UTC' });

/** `'2026-11-30'` → `'Segunda-feira, 30 de novembro'` */
export const longDate = (day: string): string => {
  const text = long.format(asUtc(day));
  return text.charAt(0).toUpperCase() + text.slice(1);
};

/** `'2026-11-30'` → `'seg.'` */
export const shortWeekday = (day: string): string => short.format(asUtc(day));

/** Link para a Home num dia. */
export const dayHref = (day: string): string => `/?d=${day}`;
