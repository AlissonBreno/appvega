import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { ApiException } from '../common/api-exception.js';
import { env } from '../config/env.js';

/**
 * Proteção contra CSRF nas rotas que agem só com o cookie (`/auth/refresh`, `/auth/logout`):
 * o cabeçalho `Origin` precisa existir e ser o `APP_ORIGIN` ou uma das `APP_ORIGINS` (o IP do
 * Wi-Fi no stack local). O `Origin` não é segredo, então a comparação comum basta.
 */
@Injectable()
export class OriginGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const origin = context.switchToHttp().getRequest<Request>().headers.origin;
    if (origin === undefined || !env.APP_ORIGINS.includes(origin)) {
      throw new ApiException('FORBIDDEN', 'Origem da requisição não permitida');
    }
    return true;
  }
}
