import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import type { Response } from 'express';
import { json } from 'express';
import helmet from 'helmet';
import { env } from './config/env.js';

@Injectable()
export class NoStoreInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler) {
    context.switchToHttp().getResponse<Response>().setHeader('Cache-Control', 'no-store');
    return next.handle();
  }
}

/**
 * Único ponto de configuração HTTP da aplicação, usado pelo `main.ts` e pelo `createTestApp`.
 * A aplicação deve ser criada com `bodyParser: false`: o parser JSON (com limite) é registrado aqui.
 */
export const configureApp = (app: NestExpressApplication) => {
  app.setGlobalPrefix('api/v1');
  app.set('trust proxy', env.TRUST_PROXY_HOPS);
  app.use(helmet());
  app.use(json({ limit: '100kb' }));
  app.use(cookieParser());
  app.useGlobalInterceptors(new NoStoreInterceptor());
  return app;
};
