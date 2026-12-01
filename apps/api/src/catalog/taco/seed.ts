import type { PrismaClient } from '@prisma/client';
import { isEmojiAllowed, newId } from '@vega/domain';
import { loadEmojiSheet } from './emoji-sheet.js';
import { loadTacoFoods } from './parse.js';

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
          update: data,
        });
      }
    },
    { timeout: 120_000 },
  );
  return foods.length;
};
