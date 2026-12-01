import { Module } from '@nestjs/common';
import { AccountModule } from '../account/account.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { PasswordQuestions } from './password.questions.js';
import { TacoEmojiCommand, TacoSeedCommand } from './taco.commands.js';
import { UserCreateCommand } from './user-create.command.js';

@Module({
  imports: [PrismaModule, AccountModule],
  providers: [UserCreateCommand, TacoEmojiCommand, TacoSeedCommand, PasswordQuestions],
})
export class CliModule {}
