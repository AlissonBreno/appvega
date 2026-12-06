import type { PrismaClient } from '@prisma/client';
import { inject } from 'vitest';

export const testDatabaseUrl = () => inject('databaseUrl');

/**
 * Esvazia os dados dos usuários entre testes, preservando o catálogo global (TACO):
 * apaga as tabelas filhas, os alimentos com dono e, por fim, os usuários.
 */
export const resetDb = async (prisma: PrismaClient) => {
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE entries, batches, favorites, meals, goals, weights, refresh_tokens',
  );
  await prisma.$executeRawUnsafe('DELETE FROM foods WHERE owner_id IS NOT NULL');
  await prisma.$executeRawUnsafe('DELETE FROM users');
};
