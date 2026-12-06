import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/configure-app.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { TestRoutesModule } from './protected-test.controller.js';

export const createTestApp = async () => {
  // As rotas /__test/* existem só aqui, nunca no AppModule.
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule, TestRoutesModule],
  }).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({ bodyParser: false });
  configureApp(app);
  await app.init();

  return { app, http: request(app.getHttpServer()), prisma: app.get(PrismaService) };
};
