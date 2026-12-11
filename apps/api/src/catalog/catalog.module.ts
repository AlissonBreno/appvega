import { Module } from '@nestjs/common';
import { FavoritesRepository } from './favorites.repository.js';
import { FoodsController } from './foods.controller.js';
import { FoodsRepository } from './foods.repository.js';
import { FoodsService } from './foods.service.js';
import { NutrientLookupQuota } from './nutrient-lookup-quota.js';

@Module({
  controllers: [FoodsController],
  providers: [FoodsService, FoodsRepository, FavoritesRepository, NutrientLookupQuota],
  exports: [FoodsRepository],
})
export class CatalogModule {}
