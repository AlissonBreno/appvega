import { Injectable } from '@nestjs/common';
import type { Prisma, RefreshToken } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';

/** Cliente do Prisma ou a transação em curso. */
export type Db = Prisma.TransactionClient;

export interface NewRefreshToken {
  id: string;
  userId: string;
  familyId: string;
  tokenHash: string;
  expiresAt: Date;
}

/**
 * Acesso à tabela `refresh_tokens`. Todo instante vem do relógio da aplicação (`now`), não do
 * banco, para que as regras de expiração e de tolerância usem uma única fonte de tempo.
 */
@Injectable()
export class RefreshTokensRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(data: NewRefreshToken, db: Db = this.prisma): Promise<RefreshToken> {
    return db.refreshToken.create({ data });
  }

  findByHash(tokenHash: string, db: Db = this.prisma): Promise<RefreshToken | null> {
    return db.refreshToken.findUnique({ where: { tokenHash } });
  }

  /**
   * Marca o token como rotacionado só se ele ainda estiver ativo. O UPDATE condicional é o
   * ponto de serialização: com duas renovações simultâneas, a segunda espera o bloqueio da
   * linha e, depois do commit da primeira, não encontra mais `revoked_at IS NULL` (devolve false).
   */
  async markRotated(id: string, replacedBy: string, now: Date, db: Db): Promise<boolean> {
    const { count } = await db.refreshToken.updateMany({
      where: { id, revokedAt: null },
      data: { revokedAt: now, replacedBy },
    });
    return count === 1;
  }

  /** A família continua válida enquanto tiver algum token ativo e não vencido. */
  async isFamilyActive(familyId: string, now: Date, db: Db = this.prisma): Promise<boolean> {
    const active = await db.refreshToken.count({
      where: { familyId, revokedAt: null, expiresAt: { gt: now } },
    });
    return active > 0;
  }

  /** Revoga todos os tokens ainda ativos da família (os já revogados mantêm o instante original). */
  async revokeFamily(familyId: string, now: Date, db: Db = this.prisma): Promise<void> {
    await db.refreshToken.updateMany({
      where: { familyId, revokedAt: null },
      data: { revokedAt: now },
    });
  }

  /** Revoga todas as famílias do usuário, exceto a informada. */
  async revokeOtherFamilies(
    userId: string,
    keepFamilyId: string,
    now: Date,
    db: Db = this.prisma,
  ): Promise<void> {
    await db.refreshToken.updateMany({
      where: { userId, familyId: { not: keepFamilyId }, revokedAt: null },
      data: { revokedAt: now },
    });
  }
}
