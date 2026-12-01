import type { PrismaClient } from '@prisma/client';
import { inject } from 'vitest';

export const testDatabaseUrl = () => inject('databaseUrl');

/** Esvazia todas as tabelas do schema public, exceto o histórico de migrações. */
export const resetDatabase = async (prisma: PrismaClient) => {
  const rows = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables
    WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'
  `;
  if (rows.length === 0) return;
  const tables = rows.map(({ tablename }) => `"public"."${tablename}"`).join(', ');
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${tables} RESTART IDENTITY CASCADE`);
};
