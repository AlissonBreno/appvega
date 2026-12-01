import { defineConfig, devices } from '@playwright/test';

/**
 * Ponta a ponta contra a stack Docker igual à produção (perfil `app` do compose.yaml).
 * Local: `bash infra/e2e-local.sh` (sobe um projeto descartável, roda e derruba).
 * Com uma stack já no ar: `pnpm e2e` (E2E_BASE_URL, padrão http://localhost:8080).
 *
 * A URL usa `localhost` (e não 127.0.0.1) porque o `APP_ORIGIN` da API é
 * `http://localhost:<porta>`: o refresh confere o cabeçalho `Origin`.
 */
const baseURL = process.env.E2E_BASE_URL || 'http://localhost:8080';
const ci = Boolean(process.env.CI);

// Default export: exigido pelo Playwright.
export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.ts',
  globalSetup: './global-setup.ts',
  outputDir: '../test-results',
  // Um único usuário de teste e um único banco: os testes rodam em série, para que os totais
  // lidos antes e depois do lote não se misturem com os de outro teste.
  fullyParallel: false,
  workers: 1,
  forbidOnly: ci,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: ci
    ? [['list'], ['html', { open: 'never', outputFolder: '../playwright-report' }]]
    : [['list']],
  use: {
    baseURL,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  // Navegadores suportados (D13): desktop (fluxo em diálogo) e Chrome Android (tela cheia).
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
});
