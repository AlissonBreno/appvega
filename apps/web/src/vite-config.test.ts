import { execFileSync } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const webRoot = resolve(__dirname, '..');
const repoRoot = resolve(webRoot, '../..');
// Modo próprio do teste: o arquivo temporário (.env.*, ignorado pelo git) não colide com um
// .env real.
const MODE = 'proxy-config-test';
const envFile = resolve(repoRoot, `.env.${MODE}.local`);

/**
 * Resolve o vite.config.ts como o `vite` faz (Node puro, cwd em apps/web): no jsdom dos testes o
 * `import.meta.url` do config não é um file: URL.
 */
const apiProxyTarget = (): string => {
  const script = `
    import { resolveConfig } from 'vite';
    const config = await resolveConfig({ mode: '${MODE}', logLevel: 'silent' }, 'serve');
    console.log(config.server.proxy['/api'].target);
  `;
  const env = { ...process.env };
  delete env.VITE_API_PROXY_TARGET;
  return execFileSync('node', ['--input-type=module', '-e', script], {
    cwd: webRoot,
    env,
    encoding: 'utf8',
  }).trim();
};

const devServer = (): { port: number; strictPort: boolean } => {
  const script = `
    import { resolveConfig } from 'vite';
    const config = await resolveConfig({ mode: '${MODE}', logLevel: 'silent' }, 'serve');
    console.log(JSON.stringify({ port: config.server.port, strictPort: config.server.strictPort }));
  `;
  return JSON.parse(
    execFileSync('node', ['--input-type=module', '-e', script], {
      cwd: webRoot,
      encoding: 'utf8',
    }),
  ) as { port: number; strictPort: boolean };
};

describe('servidor de dev do Vite', () => {
  it('fixa a porta 5173 e falha se ela estiver ocupada (APP_ORIGIN depende dela)', () => {
    expect(devServer()).toEqual({ port: 5173, strictPort: true });
  }, 30_000);
});

describe('proxy /api do Vite', () => {
  afterEach(() => {
    rmSync(envFile, { force: true });
  });

  it('usa o VITE_API_PROXY_TARGET do .env da raiz do repositório', () => {
    writeFileSync(envFile, 'VITE_API_PROXY_TARGET=http://localhost:4321\n');

    expect(apiProxyTarget()).toBe('http://localhost:4321');
  }, 30_000);

  it('sem a variável, aponta para a API local na porta 3000', () => {
    expect(apiProxyTarget()).toBe('http://localhost:3000');
  }, 30_000);
});
