import { z } from 'zod';
import { MeSchema } from './me.js';

// Apara e normaliza antes de validar: ' A@B.com ' é aceito como 'a@b.com'.
export const EmailSchema = z.string().trim().toLowerCase().max(254).pipe(z.email());
/** Regra para definir uma senha nova (o login aceita qualquer senha já existente). */
export const PasswordSchema = z.string().min(8).max(256);

export const LoginBodySchema = z.object({
  email: EmailSchema,
  password: z.string().min(1).max(256),
});
export type LoginBody = z.infer<typeof LoginBodySchema>;

export const LoginResponseSchema = z.object({ accessToken: z.string(), user: MeSchema });
export type LoginResponse = z.infer<typeof LoginResponseSchema>;

export const RefreshResponseSchema = z.object({ accessToken: z.string() });
export type RefreshResponse = z.infer<typeof RefreshResponseSchema>;

export const ChangePasswordBodySchema = z.object({
  currentPassword: z.string().min(1).max(256),
  newPassword: PasswordSchema,
});
export type ChangePasswordBody = z.infer<typeof ChangePasswordBodySchema>;
