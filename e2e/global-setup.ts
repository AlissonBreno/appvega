import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { request, type FullConfig } from '@playwright/test';

const REPO_ROOT = path.resolve(__dirname, '..');
/** Senha gerada na primeira execução contra uma stack sem `E2E_PASSWORD` (fora do git). */
const PASSWORD_FILE = path.join(__dirname, '.auth', 'password');
/** Mensagem do `user:create` quando o e-mail já existe (a única falha tolerada). */
const ALREADY_EXISTS = 'Já existe um usuário com o e-mail';

/**
 * Senha do usuário de teste: `E2E_PASSWORD` (gerada pela CI e pelo `infra/e2e-local.sh`) ou,
 * sem ela, uma aleatória guardada em `e2e/.auth/` para as próximas execuções na mesma stack.
 * Nunca vai para o log.
 */
const resolvePassword = (): string => {
  if (process.env.E2E_PASSWORD) return process.env.E2E_PASSWORD;
  if (existsSync(PASSWORD_FILE)) return readFileSync(PASSWORD_FILE, 'utf8').trim();
  const password = randomBytes(18).toString('base64url');
  mkdirSync(path.dirname(PASSWORD_FILE), { recursive: true, mode: 0o700 });
  writeFileSync(PASSWORD_FILE, `${password}\n`, { mode: 0o600 });
  return password;
};

/**
 * Cria o usuário com o CLI da API, dentro do container. O projeto do compose vem do ambiente
 * (`COMPOSE_PROJECT_NAME`, `COMPOSE_FILE`, `COMPOSE_ENV_FILES`, `COMPOSE_PROFILES`).
 */
const createUser = (email: string, password: string): void => {
  const result = spawnSync(
    'docker',
    [
      'compose',
      'exec',
      '-T',
      'api',
      'node',
      'dist/cli.js',
      'user:create',
      '--email',
      email,
      '--name',
      'E2E',
      '--password-stdin',
    ],
    { cwd: REPO_ROOT, input: `${password}\n`, encoding: 'utf8' },
  );
  if (result.error) throw result.error;
  if (result.status === 0) return;
  // Já existe: as execuções seguintes na mesma stack reaproveitam o usuário.
  if (result.stderr.includes(ALREADY_EXISTS)) return;
  throw new Error(
    `user:create falhou (código ${result.status}):\n${result.stderr.trim() || result.stdout.trim()}`,
  );
};

/**
 * Um login de verificação antes dos testes: com a senha errada (usuário criado em outra
 * execução com outra senha), para aqui com UMA falha, em vez de cada teste somar falhas no
 * limite de 5 por e-mail e por IP.
 */
const verifyLogin = async (baseURL: string, email: string, password: string): Promise<void> => {
  const api = await request.newContext({ baseURL });
  try {
    const response = await api.post('/api/v1/auth/login', { data: { email, password } });
    if (!response.ok()) {
      throw new Error(
        `Login do usuário de teste ${email} falhou (HTTP ${response.status()}). ` +
          'Se ele foi criado com outra senha, defina E2E_PASSWORD ou recrie a stack (down -v).',
      );
    }
  } finally {
    await api.dispose();
  }
};

// Default export: exigido pelo Playwright.
export default async function globalSetup(config: FullConfig): Promise<void> {
  const baseURL = config.projects[0]?.use.baseURL;
  if (!baseURL) throw new Error('baseURL ausente na config do Playwright');
  const email = process.env.E2E_EMAIL || 'e2e@example.com';
  const password = resolvePassword();
  createUser(email, password);
  await verifyLogin(baseURL, email, password);
  // Os workers herdam o ambiente do processo principal: é assim que os testes recebem a conta.
  process.env.E2E_EMAIL = email;
  process.env.E2E_PASSWORD = password;
}
