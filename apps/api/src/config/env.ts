import { resolve } from 'node:path';
import { z } from 'zod';

// src/config (ou dist/config) → raiz do repositório.
const repoRoot = resolve(__dirname, '../../../..');

const DEV_APP_ORIGIN = 'http://localhost:5173';

export const EnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    DATABASE_URL: z.string().min(1),
    JWT_SECRET: z.string().min(32),
    COOKIE_SECURE: z.stringbool().default(true),
    PORT: z.coerce.number().int().min(1).max(65_535).default(3000),
    APP_ORIGIN: z.url().optional(),
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).default(1),
    TACO_DATA_DIR: z.string().min(1).default(resolve(repoRoot, 'data/taco')),
  })
  .transform((env, ctx) => {
    if (env.APP_ORIGIN === undefined && env.NODE_ENV === 'production') {
      ctx.addIssue({ code: 'custom', path: ['APP_ORIGIN'], message: 'obrigatório em produção' });
      return z.NEVER;
    }
    return { ...env, APP_ORIGIN: env.APP_ORIGIN ?? DEV_APP_ORIGIN };
  });

export type Env = z.infer<typeof EnvSchema>;

export const parseEnv = (source: NodeJS.ProcessEnv): Env => {
  // Variáveis vazias (`FOO=` no .env) contam como ausentes, para que os padrões valham.
  const defined = Object.fromEntries(Object.entries(source).filter(([, value]) => value !== ''));
  const result = EnvSchema.safeParse(defined);
  if (!result.success) {
    throw new Error(`Configuração inválida:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
};

export const env = parseEnv(process.env);
