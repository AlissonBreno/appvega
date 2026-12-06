import { Command, CommandRunner } from 'nest-commander';
import { PrismaService } from '../prisma/prisma.service.js';
import { appendMissingEmoji } from '../catalog/taco/emoji-sheet.js';
import { loadTacoFoods } from '../catalog/taco/parse.js';
import { seedTaco } from '../catalog/taco/seed.js';
import { env } from '../config/env.js';

@Command({
  name: 'taco:emoji',
  description: 'Acrescenta ao emoji.csv os alimentos da TACO que ainda não têm emoji',
})
export class TacoEmojiCommand extends CommandRunner {
  async run(): Promise<void> {
    const added = appendMissingEmoji(env.TACO_DATA_DIR, loadTacoFoods(env.TACO_DATA_DIR));
    console.log(`emoji.csv: ${added.length} linha(s) acrescentada(s)`);
  }
}

@Command({ name: 'taco:seed', description: 'Carrega (ou atualiza) a tabela TACO no banco' })
export class TacoSeedCommand extends CommandRunner {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async run(): Promise<void> {
    const total = await seedTaco(this.prisma, env.TACO_DATA_DIR);
    console.log(`TACO: ${total} alimento(s) gravado(s)`);
  }
}
