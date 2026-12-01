import { Injectable } from '@nestjs/common';
import type { Weight } from '@vega/domain';
import { PrismaService } from '../prisma/prisma.service.js';

const toDate = (day: string) => new Date(`${day}T00:00:00.000Z`);
const toDay = (date: Date) => date.toISOString().slice(0, 10);

const toWeight = (row: { date: Date; weightKg: { toNumber(): number } }): Weight => ({
  date: toDay(row.date),
  weightKg: row.weightKg.toNumber(),
});

@Injectable()
export class WeightsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async upsert(userId: string, day: string, weightKg: number): Promise<Weight> {
    const date = toDate(day);
    const row = await this.prisma.weight.upsert({
      where: { userId_date: { userId, date } },
      create: { userId, date, weightKg },
      update: { weightKg },
    });
    return toWeight(row);
  }

  /** Pesos do usuário em ordem crescente de data; `from` e `to` (inclusivos) são opcionais. */
  async list(userId: string, from?: string, to?: string): Promise<Weight[]> {
    const rows = await this.prisma.weight.findMany({
      where: {
        userId,
        ...(from || to
          ? { date: { ...(from ? { gte: toDate(from) } : {}), ...(to ? { lte: toDate(to) } : {}) } }
          : {}),
      },
      orderBy: { date: 'asc' },
    });
    return rows.map(toWeight);
  }

  async latest(userId: string): Promise<Weight | null> {
    const row = await this.prisma.weight.findFirst({ where: { userId }, orderBy: { date: 'desc' } });
    return row ? toWeight(row) : null;
  }
}
