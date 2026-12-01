import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ensureTacoSeeded } from './catalog/taco/ensure-seeded.js';
import { AppModule } from './app.module.js';
import { env } from './config/env.js';
import { configureApp } from './configure-app.js';
import { PrismaService } from './prisma/prisma.service.js';

const bootstrap = async () => {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bodyParser: false });
  configureApp(app);
  app.enableShutdownHooks();
  const seeded = await ensureTacoSeeded(app.get(PrismaService), env.TACO_DATA_DIR);
  if (seeded > 0) console.log(`TACO: ${seeded} alimentos carregados`);
  await app.listen(env.PORT);
};

void bootstrap();
