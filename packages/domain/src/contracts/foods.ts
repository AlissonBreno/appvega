import { z } from 'zod';

export const FoodSourceSchema = z.enum(['taco', 'user', 'off']);
export type FoodSource = z.infer<typeof FoodSourceSchema>;

export const FoodListItemSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  emoji: z.string(),
  kcal: z.number(),
  isFavorite: z.boolean(),
  isOwn: z.boolean(),
});
export type FoodListItem = z.infer<typeof FoodListItemSchema>;

export const FoodDetailSchema = FoodListItemSchema.extend({
  carbG: z.number(),
  proteinG: z.number(),
  fatG: z.number(),
  fiberG: z.number().nullable(),
  nutrients: z.record(z.string(), z.number()),
  source: FoodSourceSchema,
  category: z.string().nullable(),
});
export type FoodDetail = z.infer<typeof FoodDetailSchema>;

export const FoodSearchQuerySchema = z.object({
  q: z.string().optional(),
  favorites: z.stringbool().default(false),
  limit: z.coerce.number().int().min(1).max(50).default(30),
});
export type FoodSearchQuery = z.infer<typeof FoodSearchQuerySchema>;

export const UpsertFoodBodySchema = z.object({
  name: z.string().trim().min(1).max(120),
  emoji: z.string().min(1),
  // Valores por 100 g: limites físicos que também garantem que uma porção de 5000 g
  // caiba nas colunas Decimal(6,1) dos registros (900 kcal × 50 = 45000).
  kcal: z.number().min(0).max(900),
  carbG: z.number().min(0).max(100),
  proteinG: z.number().min(0).max(100),
  fatG: z.number().min(0).max(100),
  fiberG: z.number().min(0).max(100).optional(),
  nutrients: z.record(z.string(), z.number().min(0)).optional(),
});
export type UpsertFoodBody = z.infer<typeof UpsertFoodBodySchema>;

export const EmojiSuggestionSchema = z.object({ emoji: z.string() });
export type EmojiSuggestion = z.infer<typeof EmojiSuggestionSchema>;
