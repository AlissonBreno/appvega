import { Module } from '@nestjs/common';
import { AccountService } from './account.service.js';
import { GoalsRepository } from './goals.repository.js';
import { MeController } from './me.controller.js';
import { UsersRepository } from './users.repository.js';
import { WeightsRepository } from './weights.repository.js';

@Module({
  controllers: [MeController],
  providers: [AccountService, UsersRepository, WeightsRepository, GoalsRepository],
  exports: [AccountService, GoalsRepository],
})
export class AccountModule {}
