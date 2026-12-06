import { onlineManager } from '@tanstack/react-query';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { scalePer100, sumMacros, type BatchResponse, type Day } from '@vega/domain';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatGrams, formatKcalNumber } from '~/lib/format';
import { DATE, day, FOOD_ID, MEAL_ID } from '~/test/fixtures';
import { deferred } from '~/test/query';
import { renderWithSession } from '~/test/render-with-session';
import { server } from '~/test/server';

const BATCH_ID = '0193f0a0-0000-7000-8000-000000000401';
const FEIJAO_ID = '0193f0a0-0000-7000-8000-000000000102';
const STORAGE_KEY = `vega:batch:${DATE}:${MEAL_ID}`;
const PATH = `/refeicao/${MEAL_ID}/lote?d=${DATE}`;
const arrozPer100 = { kcal: 128, carbG: 28.1, proteinG: 2.5, fatG: 0.2 };
const feijaoPer100 = { kcal: 76, carbG: 13.6, proteinG: 4.8, fatG: 0.5 };

function seedBatch() {
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      batchId: BATCH_ID,
      items: [
        {
          key: 'k1',
          foodId: FOOD_ID,
          name: 'Arroz branco cozido',
          emoji: '🍚',
          grams: 150,
          per100: arrozPer100,
          source: 'taco',
        },
        {
          key: 'k2',
          foodId: FEIJAO_ID,
          name: 'Feijão carioca cozido',
          emoji: '🫘',
          grams: 100,
          per100: feijaoPer100,
          source: 'taco',
        },
      ],
    }),
  );
}

type Body = { id: string; mealId: string; items: Array<{ foodId: string; grams: number }> };

/** Dia do teste e o POST do lote; `respond` decide cada resposta (pela ordem da chamada). */
function serve(respond: (call: number) => Response | Promise<Response>) {
  const posts: Body[] = [];
  server.use(
    http.get('*/api/v1/days/marks', () => HttpResponse.json([])),
    http.get('*/api/v1/days/:date', ({ params }) =>
      HttpResponse.json({ ...day, date: String(params.date) } satisfies Day),
    ),
    http.get('*/api/v1/foods', () => HttpResponse.json([])),
    http.post('*/api/v1/days/:date/batches', async ({ request }) => {
      posts.push((await request.json()) as Body);
      return respond(posts.length);
    }),
  );
  return posts;
}

const created = (): Response =>
  HttpResponse.json({ batchId: BATCH_ID, entries: [] } satisfies BatchResponse, { status: 201 });

const confirmButton = () => screen.getByRole('button', { name: 'Confirmar lote' }) as HTMLButtonElement;

afterEach(() => {
  vi.restoreAllMocks();
  onlineManager.setOnline(true);
});

describe('Lote', () => {
  it('lista os itens com gramas editáveis e os totais de sumMacros', async () => {
    seedBatch();
    serve(created);
    renderWithSession(PATH);
    await screen.findByRole('heading', { level: 2, name: 'Confirmar lote' });

    const arroz = screen.getByLabelText('Gramas de Arroz branco cozido') as HTMLInputElement;
    expect(arroz.value).toBe('150');
    const totals = screen.getByRole('region', { name: 'Totais do lote' });
    const expected = sumMacros([scalePer100(arrozPer100, 150), scalePer100(feijaoPer100, 100)]);
    expect(within(totals).getByText(formatKcalNumber(expected.kcal))).toBeTruthy();
    expect(within(totals).getByText(formatGrams(expected.carbG))).toBeTruthy();
    expect(within(totals).getByText(formatGrams(expected.proteinG))).toBeTruthy();
    expect(within(totals).getByText(formatGrams(expected.fatG))).toBeTruthy();

    fireEvent.change(arroz, { target: { value: '200' } });
    const after = sumMacros([scalePer100(arrozPer100, 200), scalePer100(feijaoPer100, 100)]);
    expect(within(totals).getByText(formatKcalNumber(after.kcal))).toBeTruthy();
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!).items[0].grams).toBe(200);

    fireEvent.change(arroz, { target: { value: '0' } });
    expect(arroz.getAttribute('aria-invalid')).toBe('true');
    const message = document.getElementById(arroz.getAttribute('aria-describedby')!.split(' ')[0]!);
    expect(message?.textContent).toBe('Informe entre 1 g e 5.000 g');
    expect(confirmButton().disabled).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Remover Feijão carioca cozido' }));
    expect(screen.queryByText('Feijão carioca cozido')).toBeNull();
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!).items).toHaveLength(1);
  });

  it('remover o último item volta para a busca', async () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        batchId: BATCH_ID,
        items: [
          {
            key: 'k1',
            foodId: FOOD_ID,
            name: 'Arroz branco cozido',
            emoji: '🍚',
            grams: 150,
            per100: arrozPer100,
            source: 'taco',
          },
        ],
      }),
    );
    serve(created);
    const { router } = renderWithSession(PATH);
    await screen.findByRole('heading', { level: 2, name: 'Confirmar lote' });

    fireEvent.click(screen.getByRole('button', { name: 'Remover Arroz branco cozido' }));
    await waitFor(() => expect(router.state.location.pathname).toBe(`/refeicao/${MEAL_ID}/buscar`));
    expect(router.state.location.search).toBe(`?d=${DATE}`);
    expect(await screen.findByRole('heading', { level: 2, name: 'Adicionar alimento' })).toBeTruthy();
  });

  it('"Adicionar mais alimentos" volta à busca, e o voltar da busca retorna ao lote', async () => {
    seedBatch();
    serve(created);
    const { router } = renderWithSession(PATH);
    await screen.findByRole('heading', { level: 2, name: 'Confirmar lote' });

    fireEvent.click(screen.getByRole('link', { name: 'Adicionar mais alimentos' }));
    await waitFor(() => expect(router.state.location.pathname).toBe(`/refeicao/${MEAL_ID}/buscar`));
    expect(screen.queryByRole('alertdialog')).toBeNull();

    fireEvent.click(await screen.findByRole('button', { name: 'Voltar ao lote' }));
    await waitFor(() => expect(router.state.location.pathname).toBe(`/refeicao/${MEAL_ID}/lote`));
    expect(await screen.findByRole('heading', { level: 2, name: 'Confirmar lote' })).toBeTruthy();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('o primeiro "Confirmar" falha na rede e o segundo envia o mesmo id', async () => {
    seedBatch();
    const posts = serve((call) => (call === 1 ? HttpResponse.error() : created()));
    const { router } = renderWithSession(PATH);
    await screen.findByRole('heading', { level: 2, name: 'Confirmar lote' });

    fireEvent.click(confirmButton());
    expect(await screen.findByText('Sem conexão. Tente de novo.')).toBeTruthy();
    expect(
      (screen.getByLabelText('Gramas de Arroz branco cozido') as HTMLInputElement).disabled,
    ).toBe(true);
    expect(screen.queryByRole('link', { name: 'Adicionar mais alimentos' })).toBeNull();
    expect(router.state.location.pathname).toBe(`/refeicao/${MEAL_ID}/lote`);
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!).batchId).toBe(BATCH_ID);

    await waitFor(() => expect(confirmButton().disabled).toBe(false));
    fireEvent.click(confirmButton());
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));

    expect(posts).toHaveLength(2);
    expect(posts[0]).toEqual({
      id: BATCH_ID,
      mealId: MEAL_ID,
      items: [
        { foodId: FOOD_ID, grams: 150 },
        { foodId: FEIJAO_ID, grams: 100 },
      ],
    });
    expect(posts[1]).toEqual(posts[0]);
  });

  it('enquanto está pendente, um segundo clique não faz outro POST', async () => {
    seedBatch();
    const gate = deferred();
    const posts = serve(async () => {
      await gate.promise;
      return created();
    });
    const { router } = renderWithSession(PATH);
    await screen.findByRole('heading', { level: 2, name: 'Confirmar lote' });

    fireEvent.click(confirmButton());
    fireEvent.click(confirmButton());
    await waitFor(() => expect(confirmButton().disabled).toBe(true));
    fireEvent.click(confirmButton());
    await waitFor(() => expect(posts).toHaveLength(1));

    gate.resolve();
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(posts).toHaveLength(1);
  });

  it('em caso de sucesso, navega para a Home do dia sem abrir a pergunta de descarte', async () => {
    seedBatch();
    serve(created);
    const { router } = renderWithSession(PATH);
    await screen.findByRole('heading', { level: 2, name: 'Confirmar lote' });

    fireEvent.click(confirmButton());
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(router.state.location.search).toBe(`?d=${DATE}`);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('422 com fields aponta o item indisponível e mantém o lote', async () => {
    seedBatch();
    serve(() =>
      HttpResponse.json(
        {
          error: {
            code: 'UNPROCESSABLE',
            message: 'Há alimentos indisponíveis no lote',
            fields: { 'items.1.foodId': 'Alimento indisponível' },
          },
        },
        { status: 422 },
      ),
    );
    renderWithSession(PATH);
    await screen.findByRole('heading', { level: 2, name: 'Confirmar lote' });

    fireEvent.click(confirmButton());
    expect(await screen.findByText('Há alimentos indisponíveis no lote')).toBeTruthy();
    const feijao = screen.getByLabelText('Gramas de Feijão carioca cozido');
    const ids = feijao.getAttribute('aria-describedby')!.split(' ');
    expect(ids.map((id) => document.getElementById(id)?.textContent)).toContain(
      'Alimento indisponível',
    );
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!).batchId).toBe(BATCH_ID);
  });

  it('offline, "Confirmar lote" fica desabilitado', async () => {
    seedBatch();
    serve(created);
    vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false);
    renderWithSession(PATH);
    await screen.findByRole('heading', { level: 2, name: 'Confirmar lote' });
    expect(confirmButton().disabled).toBe(true);
  });

  it('vazio, redireciona para a busca', async () => {
    serve(created);
    const { router } = renderWithSession(PATH);
    await waitFor(() => expect(router.state.location.pathname).toBe(`/refeicao/${MEAL_ID}/buscar`));
    expect(router.state.location.search).toBe(`?d=${DATE}`);
    expect(await screen.findByRole('heading', { level: 2, name: 'Adicionar alimento' })).toBeTruthy();
  });
});
