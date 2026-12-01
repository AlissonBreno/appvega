import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { ApiException } from '../common/api-exception.js';
import { env } from '../config/env.js';

// Normaliza o APP_ORIGIN (ex.: barra final) para o formato que o navegador envia no `Origin`.
const allowedOrigin = () => new URL(env.APP_ORIGIN).origin;

/**
 * Proteção contra CSRF nas rotas que agem só com o cookie (`/auth/refresh`, `/auth/logout`):
 * o cabeçalho `Origin` precisa existir e ser exatamente o `APP_ORIGIN`. O `Origin` não é
 * segredo, então a comparação comum basta.
 */
@Injectable()
export class OriginGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const origin = context.switchToHttp().getRequest<Request>().headers.origin;
    if (origin === undefined || origin !== allowedOrigin()) {
      throw new ApiException('FORBIDDEN', 'Origem da requisição não permitida');
    }
    return true;
  }
}
