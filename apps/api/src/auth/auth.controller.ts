import { Body, Controller, HttpCode, Post, Req, Res, UseGuards } from '@nestjs/common';
import {
  type ChangePasswordBody,
  ChangePasswordBodySchema,
  type LoginBody,
  LoginBodySchema,
  type LoginResponse,
  type RefreshResponse,
} from '@vega/domain';
import type { CookieOptions, Request, Response } from 'express';
import { env } from '../config/env.js';
import { type AuthSession, CurrentSession } from '../common/current-user.decorator.js';
import { Public } from '../common/public.decorator.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { AuthService, REFRESH_TOKEN_TTL_MS } from './auth.service.js';
import { OriginGuard } from './origin.guard.js';

export const REFRESH_COOKIE = 'vega_rt';

export const refreshCookieOptions = (): CookieOptions => ({
  httpOnly: true,
  secure: env.COOKIE_SECURE,
  sameSite: 'strict',
  path: '/api/v1/auth',
  maxAge: REFRESH_TOKEN_TTL_MS,
});

/** Mesmos atributos do cookie (o `Path` precisa bater), sem `maxAge`: o Express expira na hora. */
const clearRefreshCookie = (res: Response) => {
  const options = refreshCookieOptions();
  delete options.maxAge;
  res.clearCookie(REFRESH_COOKIE, options);
};

/** `trust proxy` configurado: req.ip é o IP real do cliente. */
const clientIp = (req: Request) => req.ip ?? req.socket.remoteAddress ?? 'desconhecido';

const refreshCookieFrom = (req: Request): string | undefined => {
  const value = (req.cookies as Record<string, unknown> | undefined)?.[REFRESH_COOKIE];
  return typeof value === 'string' && value !== '' ? value : undefined;
};

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(
    @Body(new ZodValidationPipe(LoginBodySchema)) body: LoginBody,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<LoginResponse> {
    const ip = clientIp(req);
    const { accessToken, rawRefresh, user } = await this.auth.login(body.email, body.password, ip);
    res.cookie(REFRESH_COOKIE, rawRefresh, refreshCookieOptions());
    return { accessToken, user };
  }

  @Public()
  @UseGuards(OriginGuard)
  @Post('refresh')
  @HttpCode(200)
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<RefreshResponse> {
    try {
      const { accessToken, rawRefresh } = await this.auth.refresh(refreshCookieFrom(req));
      res.cookie(REFRESH_COOKIE, rawRefresh, refreshCookieOptions());
      return { accessToken };
    } catch (error) {
      // Sessão inválida: o cliente não deve continuar enviando o cookie.
      clearRefreshCookie(res);
      throw error;
    }
  }

  @Public()
  @UseGuards(OriginGuard)
  @Post('logout')
  @HttpCode(204)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    await this.auth.logout(refreshCookieFrom(req));
    clearRefreshCookie(res);
  }

  @Post('password')
  @HttpCode(204)
  async changePassword(
    @Body(new ZodValidationPipe(ChangePasswordBodySchema)) body: ChangePasswordBody,
    @CurrentSession() session: AuthSession,
    @Req() req: Request,
  ): Promise<void> {
    await this.auth.changePassword(
      session.userId,
      session.familyId,
      body.currentPassword,
      body.newPassword,
      clientIp(req),
    );
  }
}
