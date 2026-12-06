import { z } from 'zod';
import { isoDaySchema } from '../dates.js';
import { PORTION_MAX_G, PORTION_MIN_G } from '../portion.js';
import { MealSchema } from './meals.js';
import { GoalsSchema, MacrosSchema } from './me.js';

const gramsSchema = z.number().min(PORTION_MIN_G).max(PORTION_MAX_G);

export const EntrySchema = z.object({
  id: z.uuid(),
  mealId: z.uuid(),
  foodId: z.uuid(),
  foodName: z.string(),
  foodEmoji: z.string(),
  grams: z.number(),
  per100: MacrosSchema,
  kcal: z.number(),
  carbG: z.number(),
  proteinG: z.number(),
  fatG: z.number(),
});
export type Entry = z.infer<typeof EntrySchema>;

export const DaySchema = z.object({
  date: isoDaySchema,
  goals: GoalsSchema,
  totals: MacrosSchema,
  meals: z.array(MealSchema.extend({ entries: z.array(EntrySchema) })),
});
export type Day = z.infer<typeof DaySchema>;

export const CreateBatchBodySchema = z.object({
  id: z.uuid(),
  mealId: z.uuid(),
  items: z.array(z.object({ foodId: z.uuid(), grams: gramsSchema })).min(1).max(50),
});
export type CreateBatchBody = z.infer<typeof CreateBatchBodySchema>;

export const BatchResponseSchema = z.object({
  batchId: z.uuid(),
  entries: z.array(EntrySchema),
});
export type BatchResponse = z.infer<typeof BatchResponseSchema>;

export const PatchEntryBodySchema = z.object({ grams: gramsSchema });
export type PatchEntryBody = z.infer<typeof PatchEntryBodySchema>;

export const MAX_DAY_MARKS_DAYS = 62;

export const DayMarksQuerySchema = z.object({
  from: isoDaySchema,
  to: isoDaySchema,
});
export type DayMarksQuery = z.infer<typeof DayMarksQuerySchema>;

export const DayMarkSchema = z.object({
  date: isoDaySchema,
  kcal: z.number().min(0),
  goalKcal: z.number().int().min(0),
});
export type DayMark = z.infer<typeof DayMarkSchema>;
export const DayMarksSchema = z.array(DayMarkSchema);
