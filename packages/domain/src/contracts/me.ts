import { z } from 'zod';
import { isoDaySchema } from '../dates.js';

export const MacrosSchema = z.object({
  kcal: z.number().min(0),
  carbG: z.number().min(0),
  proteinG: z.number().min(0),
  fatG: z.number().min(0),
});
export type MacrosContract = z.infer<typeof MacrosSchema>;

export const ThemeSchema = z.enum(['system', 'light', 'dark']);
export type Theme = z.infer<typeof ThemeSchema>;
export const SexSchema = z.enum(['female', 'male']);
export type Sex = z.infer<typeof SexSchema>;
export const ActivityLevelSchema = z.enum([
  'sedentary',
  'light',
  'moderate',
  'active',
  'very_active',
]);
export type ActivityLevel = z.infer<typeof ActivityLevelSchema>;
export const GoalSourceSchema = z.enum(['manual', 'calculated']);
export type GoalSource = z.infer<typeof GoalSourceSchema>;

export const WeightSchema = z.object({ date: isoDaySchema, weightKg: z.number() });
export type Weight = z.infer<typeof WeightSchema>;
export const PutWeightBodySchema = z.object({
  weightKg: z.number().gt(20).max(400),
});
export type PutWeightBody = z.infer<typeof PutWeightBodySchema>;

export const MeSchema = z.object({
  id: z.uuid(),
  email: z.string(),
  name: z.string(),
  sex: SexSchema.nullable(),
  birthDate: isoDaySchema.nullable(),
  heightCm: z.number().int().nullable(),
  activityLevel: ActivityLevelSchema.nullable(),
  theme: ThemeSchema,
  /** Instante de criação da conta (ISO 8601), para “Rastreando há N dias”. */
  createdAt: z.string().refine((value) => Number.isFinite(Date.parse(value)), 'Data inválida'),
  latestWeight: WeightSchema.nullable(),
});
export type Me = z.infer<typeof MeSchema>;

export const PatchMeBodySchema = z
  .object({
    name: z.string().min(1).max(80),
    sex: SexSchema.nullable(),
    birthDate: isoDaySchema.nullable(),
    heightCm: z.number().int().min(1).max(300).nullable(),
    activityLevel: ActivityLevelSchema.nullable(),
    theme: ThemeSchema,
  })
  .partial();
export type PatchMeBody = z.infer<typeof PatchMeBodySchema>;

export const GoalsSchema = z.object({
  effectiveFrom: isoDaySchema,
  kcal: z.number().int().min(0).max(20000),
  carbG: z.number().min(0).max(5000),
  proteinG: z.number().min(0).max(5000),
  fatG: z.number().min(0).max(5000),
  source: GoalSourceSchema,
});
export type Goals = z.infer<typeof GoalsSchema>;
export const GoalsQuerySchema = z.object({ date: isoDaySchema });
export type GoalsQuery = z.infer<typeof GoalsQuerySchema>;
export const PostGoalsBodySchema = z.object({
  effectiveFrom: isoDaySchema,
  kcal: z.number().int().min(0).max(20000),
  carbG: z.number().min(0).max(5000),
  proteinG: z.number().min(0).max(5000),
  fatG: z.number().min(0).max(5000),
});
export type PostGoalsBody = z.infer<typeof PostGoalsBodySchema>;
