import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { type Me, MeSchema } from '@vega/domain';
import { hashPassword } from '../auth/password.js';
import { ApiException } from '../common/api-exception.js';
import { UsersRepository } from './users.repository.js';

export const EMAIL_TAKEN_MESSAGE = 'Já existe um usuário com este e-mail';

export interface CreateUserInput {
  email: string;
  name: string;
  password: string;
  today: string;
}

@Injectable()
export class AccountService {
  constructor(private readonly users: UsersRepository) {}

  async createUserWithDefaults({ password, ...input }: CreateUserInput): Promise<Me> {
    const passwordHash = await hashPassword(password);
    try {
      const user = await this.users.createWithDefaults({ ...input, passwordHash });
      return MeSchema.parse({
        id: user.id,
        email: user.email,
        name: user.name,
        sex: null,
        birthDate: null,
        heightCm: null,
        activityLevel: null,
        theme: user.theme,
        latestWeight: null,
      });
    } catch (error) {
      // users.email é citext único: vale para qualquer capitalização.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ApiException('CONFLICT', EMAIL_TAKEN_MESSAGE);
      }
      throw error;
    }
  }
}
