import type { PrismaClient } from '@prisma/client';
import { seedTaco } from './seed.js';

/** Roda o seed só quando o catálogo TACO ainda está vazio. Devolve quantos alimentos cadastrou. */
export const ensureTacoSeeded = async (prisma: PrismaClient, dir: string): Promise<number> => {
  const existing = await prisma.food.count({ where: { source: 'taco' } });
  if (existing > 0) return 0;
  return seedTaco(prisma, dir);
};
