import type { Page } from '@playwright/test';
import { apiLogin, expect, expectAccessible, test, THEME_STORAGE_KEY } from './fixtures';

const THEMES = ['light', 'dark'] as const;
type Theme = (typeof THEMES)[number];

/** Tema salvo antes do carregamento, como o app guarda (o `theme-init.js` lê antes do React). */
const storeTheme = async (page: Page, theme: Theme) => {
  await page.emulateMedia({ colorScheme: theme });
  await page.addInitScript(
    ([key, value]) => {
      try {
        localStorage.setItem(key, value);
      } catch {
        // Sem storage: o tema segue o colorScheme emulado.
      }
    },
    [THEME_STORAGE_KEY, theme] as const,
  );
};

const expectTheme = async (page: Page, theme: Theme) => {
  const html = page.locator('html');
  if (theme === 'dark') await expect(html).toHaveClass(/(^|\s)dark(\s|$)/);
  else await expect(html).not.toHaveClass(/(^|\s)dark(\s|$)/);
};

for (const theme of THEMES) {
  test.describe(`tema ${theme === 'light' ? 'claro' : 'escuro'}`, () => {
    test('Login sem violações serious/critical', async ({ page }) => {
      await storeTheme(page, theme);
      await page.goto('/login');
      await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
      await expectTheme(page, theme);
      await expectAccessible(page, `Login (${theme})`);
    });

    test('Home, Busca, Porção, Lote e Perfil sem violações serious/critical', async ({
      page,
      account,
    }) => {
      // A abertura aplica o tema da conta: grava-o na conta (PATCH /me, como o Perfil faz)
      // e também no aparelho, para a primeira pintura já sair no tema certo.
      const token = await apiLogin(page.request, account);
      const patch = await page.request.patch('/api/v1/me', {
        headers: { Authorization: `Bearer ${token}` },
        data: { theme },
      });
      expect(patch.ok()).toBe(true);
      await storeTheme(page, theme);

      await page.goto('/');
      const addToDinner = page.getByRole('link', { name: 'Adicionar alimento ao Jantar' });
      await expect(addToDinner).toBeVisible();
      await expectTheme(page, theme);
      await expectAccessible(page, `Home (${theme})`);

      await addToDinner.click();
      await page.getByLabel('Buscar alimento').fill('arroz');
      const results = page.getByRole('list', { name: 'Resultados' });
      await expect(results.getByRole('link').first()).toBeVisible();
      await expectAccessible(page, `Busca (${theme})`);

      await results.getByRole('link').first().click();
      await expect(page.getByRole('button', { name: 'Adicionar', exact: true })).toBeVisible();
      await expectAccessible(page, `Porção (${theme})`);

      await page.getByRole('button', { name: 'Adicionar', exact: true }).click();
      await page.getByRole('link', { name: 'Lote: 1 item' }).click();
      await expect(page.getByRole('button', { name: 'Confirmar lote' })).toBeVisible();
      await expectAccessible(page, `Lote (${theme})`);

      // Esvazia o lote (sem gravar nada) antes de sair do fluxo.
      await page
        .getByRole('list', { name: 'Itens do lote' })
        .getByRole('button', { name: /^Remover / })
        .click();
      await expect(page.getByText('O lote está vazio.')).toBeVisible();

      await page.goto('/perfil');
      await expect(page.getByRole('heading', { name: 'Perfil & metas', level: 1 })).toBeVisible();
      await expect(page.getByRole('radio', { name: theme === 'light' ? 'Claro' : 'Escuro' })).toBeChecked();
      await expectTheme(page, theme);
      await expectAccessible(page, `Perfil (${theme})`);
    });
  });
}
