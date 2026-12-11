import { Injectable } from '@nestjs/common';
import {
  newId,
  NUTRIENT_LOOKUP_DAILY_LIMIT,
  type NutrientLookupQuota as LookupQuota,
  saoPauloDayRange,
} from '@vega/domain';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class NutrientLookupQuota {
  constructor(private readonly prisma: PrismaService) {}

  /** Uma transação por usuário: trava a linha do usuário, conta o dia e insere se ainda cabe. */
  reserve(userId: string, now: Date = new Date()): Promise<'reserved' | 'limit'> {
    const { start, end } = saoPauloDayRange(now);
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
      const used = await tx.nutrientLookupUse.count({
        where: { userId, createdAt: { gte: start, lt: end } },
      });
      if (used >= NUTRIENT_LOOKUP_DAILY_LIMIT) return 'limit';
      await tx.nutrientLookupUse.create({
        data: { id: newId(), userId, createdAt: now },
      });
      return 'reserved';
    });
  }

  /** Conta o dia de São Paulo. Não abre transação e não grava linha. */
  async usage(userId: string, now: Date = new Date()): Promise<LookupQuota> {
    const { start, end } = saoPauloDayRange(now);
    const used = await this.prisma.nutrientLookupUse.count({
      where: { userId, createdAt: { gte: start, lt: end } },
    });
    return { used, limit: NUTRIENT_LOOKUP_DAILY_LIMIT, resetsAt: end.toISOString() };
  }
}
