import { Body, Controller, Get, HttpCode, Param, Patch, Post, Put, Query } from '@nestjs/common';
import {
  type CreateMealBody,
  CreateMealBodySchema,
  type Meal,
  type PatchMealBody,
  PatchMealBodySchema,
  type ReorderMealsBody,
  ReorderMealsBodySchema,
} from '@vega/domain';
import { z } from 'zod';
import { CurrentUser } from '../common/current-user.decorator.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { MealsService } from './meals.service.js';

const ListQuerySchema = z.object({
  archived: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});
const IdParamSchema = z.uuid();

@Controller('meals')
export class MealsController {
  constructor(private readonly meals: MealsService) {}

  @Get()
  list(
    @CurrentUser() userId: string,
    @Query(new ZodValidationPipe(ListQuerySchema)) query: z.infer<typeof ListQuerySchema>,
  ): Promise<Meal[]> {
    return this.meals.list(userId, query.archived);
  }

  @Post()
  create(
    @CurrentUser() userId: string,
    @Body(new ZodValidationPipe(CreateMealBodySchema)) body: CreateMealBody,
  ): Promise<Meal> {
    return this.meals.create(userId, body);
  }

  @Put('order')
  reorder(
    @CurrentUser() userId: string,
    @Body(new ZodValidationPipe(ReorderMealsBodySchema)) body: ReorderMealsBody,
  ): Promise<Meal[]> {
    return this.meals.reorder(userId, body.ids);
  }

  @Patch(':id')
  patch(
    @CurrentUser() userId: string,
    @Param('id', new ZodValidationPipe(IdParamSchema)) id: string,
    @Body(new ZodValidationPipe(PatchMealBodySchema)) body: PatchMealBody,
  ): Promise<Meal> {
    return this.meals.patch(userId, id, body);
  }

  @Post(':id/archive')
  @HttpCode(200)
  archive(
    @CurrentUser() userId: string,
    @Param('id', new ZodValidationPipe(IdParamSchema)) id: string,
  ): Promise<Meal> {
    return this.meals.archive(userId, id);
  }

  @Post(':id/restore')
  @HttpCode(200)
  restore(
    @CurrentUser() userId: string,
    @Param('id', new ZodValidationPipe(IdParamSchema)) id: string,
  ): Promise<Meal> {
    return this.meals.restore(userId, id);
  }
}
