import { Body, Controller, HttpCode, Post, Req, Res } from '@nestjs/common';
import { type LoginBody, LoginBodySchema, type LoginResponse } from '@vega/domain';
import type { CookieOptions, Request, Response } from 'express';
import { env } from '../config/env.js';
import { Public } from '../common/public.decorator.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { AuthService, REFRESH_TOKEN_TTL_MS } from './auth.service.js';

export const REFRESH_COOKIE = 'vega_rt';

export const refreshCookieOptions = (): CookieOptions => ({
  httpOnly: true,
  secure: env.COOKIE_SECURE,
  sameSite: 'strict',
  path: '/api/v1/auth',
  maxAge: REFRESH_TOKEN_TTL_MS,
});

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
    // `trust proxy` configurado: req.ip é o IP real do cliente.
    const ip = req.ip ?? req.socket.remoteAddress ?? 'desconhecido';
    const { accessToken, rawRefresh, user } = await this.auth.login(body.email, body.password, ip);
    res.cookie(REFRESH_COOKIE, rawRefresh, refreshCookieOptions());
    return { accessToken, user };
  }
}
