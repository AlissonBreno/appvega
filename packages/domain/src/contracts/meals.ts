import { z } from 'zod';

export const MealSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  emoji: z.string(),
  position: z.number().int(),
  archived: z.boolean(),
});
export type Meal = z.infer<typeof MealSchema>;

export const CreateMealBodySchema = z.object({
  name: z.string().trim().min(1).max(40),
  emoji: z.string().min(1),
});
export type CreateMealBody = z.infer<typeof CreateMealBodySchema>;

export const PatchMealBodySchema = CreateMealBodySchema.partial();
export type PatchMealBody = z.infer<typeof PatchMealBodySchema>;

export const ReorderMealsBodySchema = z.object({ ids: z.array(z.uuid()).min(1) });
export type ReorderMealsBody = z.infer<typeof ReorderMealsBodySchema>;
