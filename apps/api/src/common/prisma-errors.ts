import { Prisma } from '@prisma/client';

/** Violação de unicidade (PK ou índice único), pelo client tipado (P2002) ou por SQL cru (P2010/23505). */
export const isUniqueViolation = (e: unknown): boolean => {
  if (e instanceof Prisma.PrismaClientKnownRequestError) {
    if (e.code === 'P2002') return true;
    if (e.code === 'P2010') return (e.meta as { code?: string } | undefined)?.code === '23505';
  }
  return false;
};
