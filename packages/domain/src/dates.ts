import { z } from 'zod';

const pad = (n: number, width = 2): string => String(n).padStart(width, '0');

const toIso = (d: Date): string =>
  `${pad(d.getUTCFullYear(), 4)}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;

const parseIso = (day: string): Date => {
  const [y = 0, m = 1, d = 1] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};

const isRealDay = (s: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  return toIso(parseIso(s)) === s;
};

export const isoDaySchema = z
  .string()
  .refine(isRealDay, { message: 'Data inválida (use AAAA-MM-DD)' });

/** Data local (não UTC) no formato YYYY-MM-DD. */
export const todayLocal = (now: Date = new Date()): string =>
  `${pad(now.getFullYear(), 4)}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

export const addDays = (day: string, n: number): string => {
  const d = parseIso(day);
  d.setUTCDate(d.getUTCDate() + n);
  return toIso(d);
};

/** Dias de calendário de `start` até `end` (negativo quando `end` vem antes). */
export const daysBetween = (start: string, end: string): number => {
  const ms = parseIso(end).getTime() - parseIso(start).getTime();
  return Math.round(ms / 86_400_000);
};

/** Sete dias, de segunda a domingo, da semana que contém `day`. */
export const weekOf = (day: string): string[] => {
  const dow = parseIso(day).getUTCDay(); // 0 = domingo
  const monday = addDays(day, -((dow + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
};
