import { Injectable } from '@nestjs/common';
import { type GoalSource, type Goals, GoalsSchema } from '@vega/domain';
import { newId, round1 } from '@vega/domain';
import { PrismaService } from '../prisma/prisma.service.js';

const toDate = (day: string) => new Date(`${day}T00:00:00.000Z`);

interface GoalRow {
  effectiveFrom: Date;
  kcal: number;
  carbG: { toNumber(): number };
  proteinG: { toNumber(): number };
  fatG: { toNumber(): number };
  source: string;
}

const toGoals = (row: GoalRow): Goals =>
  GoalsSchema.parse({
    effectiveFrom: row.effectiveFrom.toISOString().slice(0, 10),
    kcal: row.kcal,
    carbG: row.carbG.toNumber(),
    proteinG: row.proteinG.toNumber(),
    fatG: row.fatG.toNumber(),
    source: row.source as GoalSource,
  });

export interface GoalValues {
  kcal: number;
  carbG: number;
  proteinG: number;
  fatG: number;
}

@Injectable()
export class GoalsRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Meta vigente em `day`: a de maior `effective_from` <= `day`; se `day` é anterior a todas,
   * a mais antiga. Todo usuário nasce com uma meta, então sempre existe uma.
   */
  async currentAt(userId: string, day: string): Promise<Goals> {
    const row =
      (await this.prisma.goal.findFirst({
        where: { userId, effectiveFrom: { lte: toDate(day) } },
        orderBy: { effectiveFrom: 'desc' },
      })) ??
      (await this.prisma.goal.findFirst({ where: { userId }, orderBy: { effectiveFrom: 'asc' } }));
    if (!row) throw new Error(`Usuário ${userId} sem nenhuma meta`);
    return toGoals(row);
  }

  async listKcalByEffectiveFrom(
    userId: string,
  ): Promise<{ effectiveFrom: string; kcal: number }[]> {
    const rows = await this.prisma.goal.findMany({
      where: { userId },
      select: { effectiveFrom: true, kcal: true },
      orderBy: { effectiveFrom: 'asc' },
    });
    if (rows.length === 0) throw new Error(`Usuário ${userId} sem nenhuma meta`);
    return rows.map((row) => ({
      effectiveFrom: row.effectiveFrom.toISOString().slice(0, 10),
      kcal: row.kcal,
    }));
  }

  async upsert(userId: string, effectiveFrom: string, values: GoalValues): Promise<Goals> {
    const date = toDate(effectiveFrom);
    // Colunas Decimal(6,1): arredonda explicitamente em vez de deixar o banco fazê-lo.
    values = {
      kcal: values.kcal,
      carbG: round1(values.carbG),
      proteinG: round1(values.proteinG),
      fatG: round1(values.fatG),
    };
    const row = await this.prisma.goal.upsert({
      where: { userId_effectiveFrom: { userId, effectiveFrom: date } },
      create: { id: newId(), userId, effectiveFrom: date, ...values, source: 'manual' },
      update: { ...values, source: 'manual' },
    });
    return toGoals(row);
  }
}
