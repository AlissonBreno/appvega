import { z } from 'zod';
import { round1 } from './decimal.js';
import { isEmojiAllowed } from './emoji/allowed.js';
import { resolveEmoji } from './emoji/resolve.js';

export const NUTRIENT_LOOKUP_DAILY_LIMIT = 10;

export const NutrientLookupQuotaSchema = z.object({
  used: z.number().int().min(0),
  limit: z.literal(NUTRIENT_LOOKUP_DAILY_LIMIT),
  resetsAt: z.iso.datetime(),
});
export type NutrientLookupQuota = z.infer<typeof NutrientLookupQuotaSchema>;

export const lookupQuotaCaption = (quota: NutrientLookupQuota, now: Date): string => {
  const base = `${quota.used} de ${quota.limit}`;
  if (quota.used < quota.limit) return base;
  const ms = new Date(quota.resetsAt).getTime() - now.getTime();
  if (ms < 60 * 60 * 1000) return `${base} (em menos de 1 h)`;
  const hours = Math.ceil(ms / (60 * 60 * 1000));
  return `${base} (em ${hours} h)`;
};

export const NUTRIENT_KEYS = [
  'calcium',
  'iron',
  'sodium',
  'potassium',
  'magnesium',
  'cholesterol',
] as const;
export type NutrientKey = (typeof NUTRIENT_KEYS)[number];

const CONTROL = /[\u0000-\u001F\u007F]/;

export const NutrientLookupBodySchema = z.object({
  name: z
    .string()
    .trim()
    .min(1)
    .max(120)
    .refine((name) => !CONTROL.test(name), {
      message: 'O nome não pode ter quebra de linha nem caractere de controle',
    }),
});
export type NutrientLookupBody = z.infer<typeof NutrientLookupBodySchema>;

const macro = z.number().min(0).max(100);
const micro = z.number().min(0).max(100_000).nullable().optional();

const ResponseSchema = z.object({
  emoji: z.string().optional().default(''),
  kcal: z.number().min(0).max(900),
  carbG: macro,
  proteinG: macro,
  fatG: macro,
  fiberG: macro.nullable().optional(),
  nutrients: z
    .object({
      calcium: micro,
      iron: micro,
      sodium: micro,
      potassium: micro,
      magnesium: micro,
      cholesterol: micro,
    })
    .partial()
    .optional(),
});

export type NutrientLookupResponse = {
  emoji: string;
  kcal: number;
  carbG: number;
  proteinG: number;
  fatG: number;
  fiberG: number | null;
  nutrients: Record<NutrientKey, number | null>;
};

const SAO_PAULO = 'America/Sao_Paulo';

const zoneOffsetMs = (instant: Date): number => {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: SAO_PAULO,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
      .formatToParts(instant)
      .map((part) => [part.type, part.value]),
  );
  const asUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
    Number(parts.second),
  );
  return asUtc - instant.getTime();
};

/** Início inclusivo e fim exclusivo do dia civil de São Paulo que contém `now`. */
export const saoPauloDayRange = (now: Date): { start: Date; end: Date } => {
  const day = new Intl.DateTimeFormat('en-CA', {
    timeZone: SAO_PAULO,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
  const [year = 0, month = 1, date = 1] = day.split('-').map(Number);
  const startUtc = Date.UTC(year, month - 1, date);
  const endUtc = Date.UTC(year, month - 1, date + 1);
  return {
    start: new Date(startUtc - zoneOffsetMs(new Date(startUtc))),
    end: new Date(endUtc - zoneOffsetMs(new Date(endUtc))),
  };
};

const missingMacro = (raw: unknown): boolean => {
  if (raw === null || typeof raw !== 'object') return true;
  const body = raw as Record<string, unknown>;
  return ['kcal', 'carbG', 'proteinG', 'fatG'].some((key) => typeof body[key] !== 'number');
};

export const acceptNutrientLookup = (
  raw: unknown,
  name: string,
): { ok: true; value: NutrientLookupResponse } | { ok: false; reason: 'empty' | 'invalid' } => {
  if (missingMacro(raw)) return { ok: false, reason: 'empty' };
  const parsed = ResponseSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, reason: 'invalid' };
  const nutrients = Object.fromEntries(
    NUTRIENT_KEYS.map((key) => {
      const value = parsed.data.nutrients?.[key];
      return [key, value == null ? null : round1(value)];
    }),
  ) as Record<NutrientKey, number | null>;
  const emoji = parsed.data.emoji.trim();
  return {
    ok: true,
    value: {
      emoji: emoji !== '' && isEmojiAllowed(emoji) ? emoji : resolveEmoji(name),
      kcal: round1(parsed.data.kcal),
      carbG: round1(parsed.data.carbG),
      proteinG: round1(parsed.data.proteinG),
      fatG: round1(parsed.data.fatG),
      fiberG: parsed.data.fiberG == null ? null : round1(parsed.data.fiberG),
      nutrients,
    },
  };
};
