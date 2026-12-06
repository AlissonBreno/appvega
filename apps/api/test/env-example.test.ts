import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv as parseDotenv } from 'node:util';
import { describe, expect, it } from 'vitest';
import { parseEnv } from '../src/config/env.js';

const repoRoot = resolve(__dirname, '../../..');

// Segredos com o formato que o README manda gerar (openssl rand -hex 24/32).
const DUMMY_SECRETS: Record<string, string> = {
  JWT_SECRET: 'a'.repeat(64),
  POSTGRES_PASSWORD: 'b'.repeat(48),
  VEGA_APP_PASSWORD: 'c'.repeat(48),
};

/** O .env.example como alguém o preencheria: segredos gerados no lugar dos vazios e dos <...>. */
const filledExample = (): Record<string, string> => {
  const raw = parseDotenv(readFileSync(resolve(repoRoot, '.env.example'), 'utf8'));
  const filled: Record<string, string> = {};
  for (const [key, value = ''] of Object.entries(raw)) {
    const withSecrets = value.replace(/<([A-Z_]+)>/g, (_match, name: string) => {
      const secret = DUMMY_SECRETS[name];
      if (secret === undefined) throw new Error(`placeholder sem valor de teste: <${name}>`);
      return secret;
    });
    filled[key] = withSecrets === '' ? (DUMMY_SECRETS[key] ?? '') : withSecrets;
  }
  return filled;
};

describe('.env.example (valores do pnpm dev)', () => {
  it('passa no schema da API com os valores de desenvolvimento', () => {
    const env = parseEnv(filledExample());

    expect(env.NODE_ENV).toBe('development');
    expect(env.DATABASE_URL).toBe(
      `postgresql://vega_app:${DUMMY_SECRETS.VEGA_APP_PASSWORD}@localhost:5432/vega?schema=public`,
    );
    expect(env.PORT).toBe(3000);
    // Login pelo proxy do Vite: http (cookie sem Secure) e Origin igual à URL do Vite.
    expect(env.COOKIE_SECURE).toBe(false);
    expect(env.APP_ORIGIN).toBe('http://localhost:5173');
    expect(env.APP_ORIGINS).toEqual(['http://localhost:5173']);
    expect(env.TRUST_PROXY_HOPS).toBe(0);
  });

  it('o TACO_DATA_DIR aponta para data/taco a partir de apps/api (cwd do pnpm dev)', () => {
    const env = parseEnv(filledExample());

    expect(resolve(repoRoot, 'apps/api', env.TACO_DATA_DIR)).toBe(resolve(repoRoot, 'data/taco'));
  });

  it('APP_ORIGINS soma a origem principal e os endereços extras', () => {
    const env = parseEnv({
      ...filledExample(),
      APP_ORIGIN: 'http://localhost:8080',
      APP_ORIGINS: 'http://192.168.0.2:8080, http://192.168.0.7:8080/',
    });

    expect(env.APP_ORIGINS).toEqual([
      'http://localhost:8080',
      'http://192.168.0.2:8080',
      'http://192.168.0.7:8080',
    ]);
  });

  it('APP_ORIGINS inválida falha a configuração', () => {
    expect(() =>
      parseEnv({ ...filledExample(), APP_ORIGINS: 'nao-e-url' }),
    ).toThrow(/APP_ORIGINS/);
  });

  it('o proxy do Vite aponta para a PORT da API', () => {
    const example = filledExample();

    expect(example.VITE_API_PROXY_TARGET).toBe(`http://localhost:${example.PORT}`);
  });
});
