import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import type { BatchResponse, Day } from '@vega/domain';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { arrozDetail, DATE, day, FOOD_ID, MEAL_ID } from '~/test/fixtures';
import { deferred } from '~/test/query';
import { renderWithSession } from '~/test/render-with-session';
import { server } from '~/test/server';
import { setViewportWidth } from '~/test/setup';

const BATCH_ID = '0193f0a0-0000-7000-8000-000000000401';
const STORAGE_KEY = `vega:batch:${DATE}:${MEAL_ID}`;
const BATCH = `/refeicao/${MEAL_ID}/lote?d=${DATE}`;
const SEARCH = `/refeicao/${MEAL_ID}/buscar?d=${DATE}`;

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
          per100: { kcal: 128, carbG: 28.1, proteinG: 2.5, fatG: 0.2 },
          source: 'taco',
        },
      ],
    }),
  );
}

/** POST do lote segurado até `gate.resolve()`. */
function serveHeld() {
  const gate = deferred();
  const posts: unknown[] = [];
  server.use(
    http.get('*/api/v1/days/marks', () => HttpResponse.json([])),
    http.get('*/api/v1/days/:date', ({ params }) =>
      HttpResponse.json({ ...day, date: String(params.date) } satisfies Day),
    ),
    http.get('*/api/v1/foods', () => HttpResponse.json([])),
    http.get('*/api/v1/foods/:id', () => HttpResponse.json(arrozDetail)),
    http.post('*/api/v1/days/:date/batches', async ({ request }) => {
      posts.push(await request.json());
      await gate.promise;
      return HttpResponse.json({ batchId: BATCH_ID, entries: [] } satisfies BatchResponse, {
        status: 201,
      });
    }),
  );
  return { gate, posts };
}

const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));

async function startConfirm() {
  await screen.findByRole('heading', { level: 2, name: 'Confirmar lote' });
  await settle();
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar lote' }));
  await waitFor(() =>
    expect((screen.getByRole('button', { name: 'Confirmar lote' }) as HTMLButtonElement).disabled).toBe(
      true,
    ),
  );
}

describe('Lote com a confirmação pendente', () => {
  it('trava a edição, a remoção e "Adicionar mais alimentos"; no fim o localStorage fica limpo', async () => {
    seedBatch();
    const { gate } = serveHeld();
    const { router } = renderWithSession(BATCH);
    await startConfirm();

    expect((screen.getByLabelText('Gramas de Arroz branco cozido') as HTMLInputElement).disabled).toBe(
      true,
    );
    expect(
      (screen.getByRole('button', { name: 'Remover Arroz branco cozido' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(screen.queryByRole('link', { name: 'Adicionar mais alimentos' })).toBeNull();
    expect(
      (screen.getByRole('button', { name: 'Adicionar mais alimentos' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);

    gate.resolve();
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('Esc durante a confirmação não oferece "Descartar" e mantém o lote', async () => {
    seedBatch();
    const { gate, posts } = serveHeld();
    const { router } = renderWithSession(BATCH);
    await startConfirm();

    fireEvent.keyDown(window, { key: 'Escape' });
    const notice = await screen.findByRole('alertdialog', { name: 'Confirmando o lote…' });
    expect(notice).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Descartar' })).toBeNull();
    expect(router.state.location.pathname).toBe(`/refeicao/${MEAL_ID}/lote`);
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!).batchId).toBe(BATCH_ID);

    gate.resolve();
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(posts).toHaveLength(1);
  });

  it('no desktop, "Fechar" durante a confirmação mantém o lote e não descarta', async () => {
    setViewportWidth(1280);
    seedBatch();
    const { gate } = serveHeld();
    const { router } = renderWithSession(BATCH);
    await startConfirm();

    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }));
    await screen.findByRole('alertdialog', { name: 'Confirmando o lote…' });
    expect(screen.queryByRole('button', { name: 'Descartar' })).toBeNull();
    expect(router.state.location.pathname).toBe(`/refeicao/${MEAL_ID}/lote`);

    gate.resolve();
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('o sucesso limpa o lote mesmo se a tela do lote já tiver saído', async () => {
    seedBatch();
    const { gate } = serveHeld();
    const { router } = renderWithSession(BATCH);
    await startConfirm();

    // A ida forçada ao login (sessão encerrada) passa pelo guarda e desmonta o fluxo.
    await act(() => router.navigate('/login'));
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Confirmar lote' })).toBeNull());

    gate.resolve();
    await waitFor(() => expect(localStorage.getItem(STORAGE_KEY)).toBeNull());
  });
});

describe('DiscardGuard e a sessão', () => {
  it('com itens no lote, a sessão expirada leva ao /login sem perguntar e o lote fica salvo', async () => {
    seedBatch();
    serveHeld();
    const { router } = renderWithSession(SEARCH);
    const input = await screen.findByLabelText('Buscar alimento');
    await settle();

    server.use(
      http.get('*/api/v1/foods', () =>
        HttpResponse.json({ error: { code: 'UNAUTHORIZED', message: 'x' } }, { status: 401 }),
      ),
      http.post('*/api/v1/auth/refresh', () =>
        HttpResponse.json({ error: { code: 'UNAUTHORIZED', message: 'x' } }, { status: 401 }),
      ),
    );
    fireEvent.change(input, { target: { value: 'feijao' } });

    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!).batchId).toBe(BATCH_ID);
  });

  it('com itens no lote, navegar direto para /login não pergunta', async () => {
    seedBatch();
    serveHeld();
    const { router } = renderWithSession(SEARCH);
    await screen.findByLabelText('Buscar alimento');
    await settle();

    const visited: string[] = [];
    router.subscribe((state) => visited.push(state.location.pathname));
    await act(() => router.navigate('/login', { replace: true }));
    // Chegou ao login (que, com a sessão ainda válida no teste, segue para a Home) sem perguntar.
    expect(visited).toContain('/login');
    expect(router.state.location.pathname).not.toContain('/refeicao/');
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(localStorage.getItem(STORAGE_KEY)).not.toBeNull();
  });
});
