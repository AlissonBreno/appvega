import { Injectable } from '@nestjs/common';
import { DEFAULT_GOALS, DEFAULT_MEALS, newId } from '@vega/domain';
import { PrismaService } from '../prisma/prisma.service.js';

export interface NewUser {
  email: string;
  name: string;
  passwordHash: string;
  /** Dia (YYYY-MM-DD) em que a meta padrão passa a valer. */
  today: string;
}

@Injectable()
export class UsersRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Cria o usuário, as refeições e a meta padrão. A escrita aninhada do Prisma roda numa única
   * transação: se qualquer parte falhar (e-mail repetido, por exemplo), nada é gravado.
   */
  createWithDefaults({ email, name, passwordHash, today }: NewUser) {
    return this.prisma.user.create({
      data: {
        id: newId(),
        email,
        name,
        passwordHash,
        meals: {
          create: DEFAULT_MEALS.map((meal, position) => ({ id: newId(), ...meal, position })),
        },
        goals: {
          create: {
            id: newId(),
            effectiveFrom: new Date(`${today}T00:00:00.000Z`),
            ...DEFAULT_GOALS,
            source: 'manual',
          },
        },
      },
    });
  }
}
