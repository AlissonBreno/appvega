import type { Page } from '@playwright/test';
import { expect, formatKcal, normalize, test } from './fixtures';

type Food = { id: string; name: string };
type Entry = { id: string; foodId: string; foodName: string; grams: number; kcal: number };
type Day = {
  date: string;
  totals: { kcal: number };
  meals: Array<{ id: string; name: string; entries: Entry[] }>;
};

const isPath = (url: string, pathname: string) => new URL(url).pathname === pathname;

/**
 * Busca `term` no fluxo e abre o primeiro resultado da API cujo nome começa pelo termo
 * (sem acento): "feijao" → "Feijão, …". Devolve o alimento escolhido.
 */
const pickFood = async (page: Page, term: string): Promise<Food> => {
  const search = page.waitForResponse(
    (response) =>
      isPath(response.url(), '/api/v1/foods') &&
      new URL(response.url()).searchParams.get('q') === term &&
      response.ok(),
  );
  await page.getByLabel('Buscar alimento').fill(term);
  const foods = (await (await search).json()) as Food[];
  const food = foods.find((candidate) => normalize(candidate.name).startsWith(term));
  expect(food, `um resultado da TACO começando por "${term}"`).toBeDefined();
  const chosen = food as Food;

  const results = page.getByRole('list', { name: 'Resultados' });
  await results
    .getByRole('listitem')
    .filter({ has: page.getByText(chosen.name, { exact: true }) })
    .getByRole('link')
    .click();
  await expect(page.getByRole('heading', { name: chosen.name })).toBeVisible();
  return chosen;
};

const addPortion = async (page: Page, grams: number) => {
  await page.getByLabel('Quantidade em gramas').fill(String(grams));
  await page.getByRole('button', { name: 'Adicionar', exact: true }).click();
  await expect(page.getByLabel('Buscar alimento')).toBeVisible();
};

const getDay = async (page: Page, token: string, date: string): Promise<Day> => {
  const response = await page.request.get(`/api/v1/days/${date}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  expect(response.ok()).toBe(true);
  return (await response.json()) as Day;
};

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const sumKcal = (entries: Entry[]) => entries.reduce((sum, entry) => sum + entry.kcal, 0);

test('fluxo principal: login, lote com 2 alimentos no Almoço, confirmação e totais do dia', async ({
  page,
  account,
}) => {
  // 1. Login pela tela.
  await page.goto('/');
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel('E-mail').fill(account.email);
  await page.getByLabel('Senha').fill(account.password);
  const loginResponse = page.waitForResponse((response) =>
    isPath(response.url(), '/api/v1/auth/login'),
  );
  await page.getByRole('button', { name: 'Entrar' }).click();
  expect((await loginResponse).status()).toBe(200);
  // O token da tela fica só na memória do app; o teste usa o da resposta para ler o dia na API.
  const { accessToken } = (await (await loginResponse).json()) as { accessToken: string };

  // 2. "+" no Almoço. O dia do fluxo é o do link (o dia local do navegador).
  const addToLunch = page.getByRole('link', { name: 'Adicionar alimento ao Almoço' });
  await expect(addToLunch).toBeVisible();
  const date = new URL((await addToLunch.getAttribute('href')) ?? '', page.url()).searchParams.get(
    'd',
  );
  expect(date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  const day = date as string;
  const before = await getDay(page, accessToken, day);
  const lunch = before.meals.find((meal) => meal.name === 'Almoço');
  expect(lunch, 'refeição padrão Almoço').toBeDefined();
  const lunchId = (lunch as Day['meals'][number]).id;

  await addToLunch.click();
  await expect(page).toHaveURL(new RegExp(`/refeicao/${lunchId}/buscar`));

  // 3–6. Feijão 100 g e arroz 150 g no lote.
  const beans = await pickFood(page, 'feijao');
  await addPortion(page, 100);
  const rice = await pickFood(page, 'arroz');
  await addPortion(page, 150);

  // 7. O lote mostra os 2 itens.
  await page.getByRole('link', { name: 'Lote: 2 itens' }).click();
  await expect(page).toHaveURL(new RegExp(`/refeicao/${lunchId}/lote`));
  const batchItems = page.getByRole('list', { name: 'Itens do lote' }).getByRole('listitem');
  await expect(batchItems).toHaveCount(2);
  await expect(batchItems.nth(0)).toContainText(beans.name);
  await expect(batchItems.nth(1)).toContainText(rice.name);

  // 8. Confirmar: os valores oficiais vêm da resposta da API.
  const batchResponse = page.waitForResponse(
    (response) =>
      isPath(response.url(), `/api/v1/days/${day}/batches`) &&
      response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Confirmar lote' }).click();
  expect((await batchResponse).status()).toBe(201);
  const { entries } = (await (await batchResponse).json()) as { entries: Entry[] };
  expect(entries.map(({ foodId, grams }) => ({ foodId, grams }))).toEqual([
    { foodId: beans.id, grams: 100 },
    { foodId: rice.id, grams: 150 },
  ]);
  const batchKcal = sumKcal(entries);

  // A Home mostra os 2 itens, e o total do dia é o anterior mais o que a API calculou.
  await expect(page).toHaveURL(/\/(\?d=\d{4}-\d{2}-\d{2})?$/);
  const after = await getDay(page, accessToken, day);
  expect(after.totals.kcal).toBeCloseTo(before.totals.kcal + batchKcal, 1);
  const lunchAfter = after.meals.find((meal) => meal.id === lunchId) as Day['meals'][number];
  expect(lunchAfter.entries.map((entry) => entry.id)).toEqual(
    expect.arrayContaining(entries.map((entry) => entry.id)),
  );

  const expectHome = async () => {
    const lunchCard = page.getByRole('region', { name: 'Almoço' });
    // Outras execuções no mesmo dia podem ter deixado o mesmo alimento no Almoço: o número de
    // linhas de cada um é o que a API devolve para a refeição.
    for (const entry of entries) {
      const sameFood = lunchAfter.entries.filter((other) => other.foodId === entry.foodId);
      await expect(
        lunchCard.getByRole('link', { name: new RegExp(`^Editar ${escapeRegExp(entry.foodName)} `) }),
      ).toHaveCount(sameFood.length);
    }
    await expect(
      lunchCard.locator('header').getByText(formatKcal(sumKcal(lunchAfter.entries)), { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText('Consumido').locator('xpath=following-sibling::span[1]'),
    ).toHaveText(formatKcal(after.totals.kcal));
  };
  await expectHome();

  // Depois de recarregar (nova abertura: refresh pelo cookie e GET do dia), tudo continua lá.
  await page.reload();
  await expectHome();
});
