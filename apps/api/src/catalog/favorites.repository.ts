import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class FavoritesRepository {
  constructor(private readonly prisma: PrismaService) {}

  async isFavorite(userId: string, foodId: string): Promise<boolean> {
    return (await this.prisma.favorite.count({ where: { userId, foodId } })) > 0;
  }

  /** Idempotente: favoritar de novo não duplica nem falha. */
  async add(userId: string, foodId: string): Promise<void> {
    await this.prisma.favorite.upsert({
      where: { userId_foodId: { userId, foodId } },
      create: { userId, foodId },
      update: {},
    });
  }

  /** Idempotente: remover o que não existe não falha. */
  async remove(userId: string, foodId: string): Promise<void> {
    await this.prisma.favorite.deleteMany({ where: { userId, foodId } });
  }
}
