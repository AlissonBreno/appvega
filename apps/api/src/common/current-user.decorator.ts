import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';

/** Sessão autenticada que a `JwtGuard` anexa à requisição. */
export interface AuthSession {
  userId: string;
  familyId: string;
}

export type AuthenticatedRequest = Request & { auth?: AuthSession };

/** Devolve o `userId` do token de acesso. Só faz sentido em rotas protegidas pela `JwtGuard`. */
export const CurrentUser = createParamDecorator((_data: unknown, ctx: ExecutionContext): string => {
  const auth = ctx.switchToHttp().getRequest<AuthenticatedRequest>().auth;
  if (!auth) {
    // Erro de programação (rota @Public usando @CurrentUser): vira 500 e vai para o log.
    throw new Error('@CurrentUser() usado numa rota sem sessão autenticada');
  }
  return auth.userId;
});

/** Devolve a sessão inteira (`userId` e `familyId` do token de acesso). Só em rotas protegidas. */
export const CurrentSession = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthSession => {
    const auth = ctx.switchToHttp().getRequest<AuthenticatedRequest>().auth;
    if (!auth) {
      throw new Error('@CurrentSession() usado numa rota sem sessão autenticada');
    }
    return auth;
  },
);
