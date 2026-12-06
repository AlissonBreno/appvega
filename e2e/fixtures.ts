import AxeBuilder from '@axe-core/playwright';
import { test as base, expect, type APIRequestContext, type Page } from '@playwright/test';

export { expect };

export type Account = { email: string; password: string };

/** Mesma formatação do app (`apps/web/src/lib/format.ts`): kcal sem casas, pt-BR. */
const kcalFormat = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
export const formatKcal = (value: number): string => `${kcalFormat.format(value)} kcal`;

/** Sem acento e em minúsculas, para comparar nomes da TACO com o termo buscado. */
export const normalize = (text: string): string =>
  text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

/** Tema salvo pelo app (`THEME_STORAGE_KEY` em apps/web/src/theme/theme-context.ts). */
export const THEME_STORAGE_KEY = 'vega:theme';

/**
 * Login pela API no contexto do navegador (o cookie de renovação fica no mesmo contexto das
 * páginas). Cada teste abre a própria sessão: o refresh rotaciona o cookie a cada abertura do
 * app, e reusar um cookie já rotacionado depois de 30 s revoga a família (spec §8), então um
 * `storageState` gravado uma vez no setup não serviria para os testes seguintes. Login com
 * sucesso não conta no limite de tentativas (só falhas contam).
 */
export const apiLogin = async (request: APIRequestContext, account: Account): Promise<string> => {
  const response = await request.post('/api/v1/auth/login', { data: account });
  expect(response.status(), 'login do usuário de teste pela API').toBe(200);
  const { accessToken } = (await response.json()) as { accessToken: string };
  return accessToken;
};

/** Espera as animações da tela (abertura do diálogo, transições) terminarem. */
export const settle = async (page: Page): Promise<void> => {
  await page.evaluate(() =>
    Promise.all(document.getAnimations().map((animation) => animation.finished.catch(() => null))),
  );
};

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa'];
const BLOCKING_IMPACTS = new Set(['serious', 'critical']);

/** axe com as regras WCAG 2.0/2.1/2.2 A e AA; falha (soft) em violação `serious` ou `critical`. */
export const expectAccessible = async (page: Page, screen: string): Promise<void> => {
  await settle(page);
  const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  const blocking = results.violations
    .filter((violation) => BLOCKING_IMPACTS.has(violation.impact ?? ''))
    .map((violation) => ({
      rule: violation.id,
      impact: violation.impact,
      help: violation.help,
      targets: violation.nodes.map((node) => ({
        target: node.target.join(' '),
        summary: node.failureSummary,
      })),
    }));
  expect.soft(blocking, `axe em ${screen}`).toEqual([]);
};

type CspWindow = Window & {
  __cspViolations?: string[];
  __vegaReportCsp?: (violation: string) => Promise<void>;
};

export const test = base.extend<{ account: Account }>({
  account: async ({}, use) => {
    const { E2E_EMAIL: email, E2E_PASSWORD: password } = process.env;
    if (!email || !password) throw new Error('Conta de teste ausente: o global-setup não rodou?');
    await use({ email, password });
  },

  /**
   * CSP (spec §11.1): toda página registra os eventos `securitypolicyviolation` (em
   * `window.__cspViolations` e, para sobreviver a navegações e recargas, no processo do teste)
   * e os erros de console da CSP. No fim de cada teste, a lista tem que estar vazia.
   */
  page: async ({ page }, use) => {
    const violations: string[] = [];
    await page.exposeBinding('__vegaReportCsp', (_source, violation: string) => {
      violations.push(violation);
    });
    await page.addInitScript(() => {
      const target = window as CspWindow;
      target.__cspViolations = [];
      document.addEventListener(
        'securitypolicyviolation',
        (event) => {
          const where = `${event.sourceFile || event.documentURI}:${event.lineNumber}`;
          const violation = `${event.effectiveDirective} bloqueou ${event.blockedURI || 'inline'} (${where})`;
          target.__cspViolations?.push(violation);
          void target.__vegaReportCsp?.(violation);
        },
        true,
      );
    });
    page.on('console', (message) => {
      if (message.type() === 'error' && /content security policy/i.test(message.text())) {
        violations.push(`console: ${message.text()}`);
      }
    });

    await use(page);

    const current = await page
      .evaluate(() => (window as CspWindow).__cspViolations ?? [])
      .catch(() => [] as string[]);
    expect([...new Set([...violations, ...current])], 'violações de CSP').toEqual([]);
  },
});
