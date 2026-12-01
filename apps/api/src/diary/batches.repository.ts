import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type { Db } from './meals.repository.js';

@Injectable()
export class BatchesRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Transação interativa (READ COMMITTED) onde o lote e os registros são gravados juntos. */
  transaction<T>(fn: (db: Db) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(fn);
  }

  /** O lote pelo id, de qualquer usuário (para distinguir reenvio de conflito). */
  findById(id: string, db: Db = this.prisma) {
    return db.batch.findUnique({ where: { id }, select: { id: true, userId: true } });
  }

  async create(
    data: { id: string; userId: string; mealId: string; date: Date },
    db: Db,
  ): Promise<void> {
    await db.batch.create({ data });
  }
}
