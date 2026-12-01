import type { PrismaClient } from '@prisma/client';
import { isEmojiAllowed, newId } from '@vega/domain';
import { loadEmojiSheet } from './emoji-sheet.js';
import { loadTacoFoods } from './parse.js';

/**
 * Atualiza o catálogo TACO e remove o que saiu do CSV (hard delete se ninguém referencia;
 * soft delete, via deleted_at, se há entradas ou favoritos).
 * `ensureTacoSeeded` só semeia catálogo vazio: instalações existentes precisam rodar
 * `taco:seed` manualmente para aplicar remoções (spec D9).
 */
export const seedTaco = async (prisma: PrismaClient, dir: string): Promise<number> => {
  const foods = loadTacoFoods(dir);
  const emojis = loadEmojiSheet(dir);

  // Valida tudo antes de escrever, para não deixar o catálogo pela metade.
  for (const food of foods) {
    const emoji = emojis.get(food.externalId);
    if (emoji === undefined) throw new Error(`emoji.csv sem linha para taco_id ${food.externalId}`);
    if (!isEmojiAllowed(emoji)) {
      throw new Error(`Emoji "${emoji}" não permitido para taco_id ${food.externalId}`);
    }
  }

  await prisma.$transaction(
    async (tx) => {
      for (const food of foods) {
        const data = {
          category: food.category,
          name: food.name,
          emoji: emojis.get(food.externalId) as string,
          kcal: food.kcal,
          carbG: food.carbG,
          proteinG: food.proteinG,
          fatG: food.fatG,
          fiberG: food.fiberG,
          nutrients: food.nutrients,
        };
        await tx.food.upsert({
          where: { source_externalId: { source: 'taco', externalId: food.externalId } },
          create: { id: newId(), source: 'taco', externalId: food.externalId, ...data },
          update: { ...data, deletedAt: null },
        });
      }

      const keep = foods.map((food) => food.externalId);
      const stale = await tx.food.findMany({
        where: { source: 'taco', externalId: { notIn: keep } },
        select: { id: true, _count: { select: { entries: true, favorites: true } } },
      });
      const unused = stale.filter((f) => f._count.entries + f._count.favorites === 0).map((f) => f.id);
      const used = stale.filter((f) => f._count.entries + f._count.favorites > 0).map((f) => f.id);
      await tx.food.deleteMany({ where: { id: { in: unused } } });
      await tx.food.updateMany({
        where: { id: { in: used }, deletedAt: null },
        data: { deletedAt: new Date() },
      });
    },
    { timeout: 120_000 },
  );
  return foods.length;
};
