import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, Query } from '@nestjs/common';
import {
  type EmojiSuggestion,
  type FoodDetail,
  type FoodListItem,
  type FoodSearchQuery,
  FoodSearchQuerySchema,
  type NutrientLookupBody,
  NutrientLookupBodySchema,
  type NutrientLookupQuota,
  type NutrientLookupResponse,
  resolveEmoji,
  type UpsertFoodBody,
  UpsertFoodBodySchema,
} from '@vega/domain';
import { z } from 'zod';
import { CurrentUser } from '../common/current-user.decorator.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { FoodsService } from './foods.service.js';

const IdParamSchema = z.uuid();
const EmojiSuggestionQuerySchema = z.object({ name: z.string().trim().min(1).max(120) });

@Controller('foods')
export class FoodsController {
  constructor(private readonly foods: FoodsService) {}

  @Get()
  search(
    @CurrentUser() userId: string,
    @Query(new ZodValidationPipe(FoodSearchQuerySchema)) query: FoodSearchQuery,
  ): Promise<FoodListItem[]> {
    return this.foods.search(userId, query);
  }

  // Declarada antes de `:id` para não ser capturada por ela.
  @Get('emoji-suggestion')
  emojiSuggestion(
    @Query(new ZodValidationPipe(EmojiSuggestionQuerySchema))
    query: z.infer<typeof EmojiSuggestionQuerySchema>,
  ): EmojiSuggestion {
    return { emoji: resolveEmoji(query.name) };
  }

  // Declarada antes de `:id` para não ser capturada por ela.
  @Get('nutrient-lookup-quota')
  quota(@CurrentUser() userId: string): Promise<NutrientLookupQuota> {
    return this.foods.quota(userId);
  }

  @Post('nutrient-lookup')
  @HttpCode(200)
  lookup(
    @CurrentUser() userId: string,
    @Body(new ZodValidationPipe(NutrientLookupBodySchema)) body: NutrientLookupBody,
  ): Promise<NutrientLookupResponse> {
    return this.foods.lookup(userId, body.name);
  }

  @Get(':id')
  get(
    @CurrentUser() userId: string,
    @Param('id', new ZodValidationPipe(IdParamSchema)) id: string,
  ): Promise<FoodDetail> {
    return this.foods.get(userId, id);
  }

  @Post()
  create(
    @CurrentUser() userId: string,
    @Body(new ZodValidationPipe(UpsertFoodBodySchema)) body: UpsertFoodBody,
  ): Promise<FoodDetail> {
    return this.foods.create(userId, body);
  }

  @Patch(':id')
  update(
    @CurrentUser() userId: string,
    @Param('id', new ZodValidationPipe(IdParamSchema)) id: string,
    @Body(new ZodValidationPipe(UpsertFoodBodySchema)) body: UpsertFoodBody,
  ): Promise<FoodDetail> {
    return this.foods.update(userId, id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(
    @CurrentUser() userId: string,
    @Param('id', new ZodValidationPipe(IdParamSchema)) id: string,
  ): Promise<void> {
    return this.foods.remove(userId, id);
  }

  @Put(':id/favorite')
  @HttpCode(204)
  addFavorite(
    @CurrentUser() userId: string,
    @Param('id', new ZodValidationPipe(IdParamSchema)) id: string,
  ): Promise<void> {
    return this.foods.addFavorite(userId, id);
  }

  @Delete(':id/favorite')
  @HttpCode(204)
  removeFavorite(
    @CurrentUser() userId: string,
    @Param('id', new ZodValidationPipe(IdParamSchema)) id: string,
  ): Promise<void> {
    return this.foods.removeFavorite(userId, id);
  }
}
