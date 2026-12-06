import { Module } from '@nestjs/common';
import { AccountModule } from '../account/account.module.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { BatchesRepository } from './batches.repository.js';
import { DaysController } from './days.controller.js';
import { DaysService } from './days.service.js';
import { EntriesController } from './entries.controller.js';
import { EntriesRepository } from './entries.repository.js';
import { MealsController } from './meals.controller.js';
import { MealsRepository } from './meals.repository.js';
import { MealsService } from './meals.service.js';

@Module({
  imports: [AccountModule, CatalogModule],
  controllers: [MealsController, DaysController, EntriesController],
  providers: [MealsService, MealsRepository, DaysService, BatchesRepository, EntriesRepository],
  exports: [MealsRepository],
})
export class DiaryModule {}
