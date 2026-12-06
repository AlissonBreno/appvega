import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import type { NextFunction, Request, Response } from 'express';
import { json } from 'express';
import helmet from 'helmet';
import { env } from './config/env.js';

// Middleware (não interceptor): precisa valer para todas as respostas, inclusive erros de
// middleware (413, JSON malformado) e rotas inexistentes (404), que nunca chegam a um handler.
export const noStore = (_req: Request, res: Response, next: NextFunction) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
};

/**
 * Único ponto de configuração HTTP da aplicação, usado pelo `main.ts` e pelo `createTestApp`.
 * A aplicação deve ser criada com `bodyParser: false`: o parser JSON (com limite) é registrado aqui.
 */
export const configureApp = (app: NestExpressApplication) => {
  app.setGlobalPrefix('api/v1');
  app.set('trust proxy', env.TRUST_PROXY_HOPS);
  app.use(noStore);
  app.use(helmet());
  app.use(json({ limit: '100kb' }));
  app.use(cookieParser());
  return app;
};
