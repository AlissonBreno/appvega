import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { AuthenticatedRequest } from '../common/current-user.decorator.js';
import { ApiException } from '../common/api-exception.js';
import { IS_PUBLIC_KEY } from '../common/public.decorator.js';

export interface AccessTokenPayload {
  sub: string;
  fam: string;
}

const isPayload = (value: unknown): value is AccessTokenPayload => {
  if (typeof value !== 'object' || value === null) return false;
  const { sub, fam, exp } = value as Record<string, unknown>;
  // Sem `exp` o jsonwebtoken aceitaria o token para sempre: exigimos a validade.
  return typeof sub === 'string' && typeof fam === 'string' && typeof exp === 'number';
};

/**
 * Guarda global: toda rota exige `Authorization: Bearer <jwt>`, exceto as marcadas com
 * `@Public()`. O token é verificado só com HS256 (recusa `alg: none` e outros algoritmos).
 */
@Injectable()
export class JwtGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean | undefined>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const [scheme, token] = req.headers.authorization?.split(' ') ?? [];
    if (scheme?.toLowerCase() !== 'bearer' || !token) throw unauthorized();

    let payload: unknown;
    try {
      payload = await this.jwt.verifyAsync<object>(token, { algorithms: ['HS256'] });
    } catch {
      throw unauthorized();
    }
    if (!isPayload(payload)) throw unauthorized();

    req.auth = { userId: payload.sub, familyId: payload.fam };
    return true;
  }
}

const unauthorized = () => new ApiException('UNAUTHORIZED', 'Sessão inválida ou expirada');
