import { Module } from '@nestjs/common';
import { AccountModule } from '../account/account.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { PasswordQuestions } from './password.questions.js';
import { UserCreateCommand } from './user-create.command.js';

@Module({
  imports: [PrismaModule, AccountModule],
  providers: [UserCreateCommand, PasswordQuestions],
})
export class CliModule {}
