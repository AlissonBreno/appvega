import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { EmailSchema, type Me, MeSchema, PasswordSchema } from '@vega/domain';
import { z } from 'zod';
import { hashPassword } from '../auth/password.js';
import { ApiException } from '../common/api-exception.js';
import { UsersRepository } from './users.repository.js';

export const EMAIL_TAKEN_MESSAGE = 'Já existe um usuário com este e-mail';

const CreateUserSchema = z.object({
  email: EmailSchema,
  name: z.string().trim().min(1).max(80),
  password: PasswordSchema,
});

export interface CreateUserInput {
  email: string;
  name: string;
  password: string;
  today: string;
}

@Injectable()
export class AccountService {
  constructor(private readonly users: UsersRepository) {}

  async createUserWithDefaults({ today, ...raw }: CreateUserInput): Promise<Me> {
    const parsed = CreateUserSchema.safeParse(raw);
    if (!parsed.success) {
      const fields: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        fields[issue.path.map(String).join('.')] ??= issue.message;
      }
      throw new ApiException('VALIDATION', 'Dados inválidos', fields);
    }
    const { password, ...input } = parsed.data;
    const passwordHash = await hashPassword(password);
    try {
      const user = await this.users.createWithDefaults({ ...input, today, passwordHash });
      return MeSchema.parse({
        id: user.id,
        email: user.email,
        name: user.name,
        sex: null,
        birthDate: null,
        heightCm: null,
        activityLevel: null,
        theme: user.theme,
        createdAt: user.createdAt.toISOString(),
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
