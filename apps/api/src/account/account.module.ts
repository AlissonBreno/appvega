import { Module } from '@nestjs/common';
import { AccountService } from './account.service.js';
import { UsersRepository } from './users.repository.js';

@Module({
  providers: [AccountService, UsersRepository],
  exports: [AccountService],
})
export class AccountModule {}
