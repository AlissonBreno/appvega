import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import type { Day } from '@vega/domain';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { arrozDetail, DATE, day, FOOD_ID, MEAL_ID } from '~/test/fixtures';
import { renderWithSession } from '~/test/render-with-session';
import { server } from '~/test/server';
import { setViewportWidth } from '~/test/setup';

const STORAGE_KEY = `vega:batch:${DATE}:${MEAL_ID}`;
const SEARCH = `/refeicao/${MEAL_ID}/buscar?d=${DATE}`;

function seedBatch() {
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      batchId: '0193f0a0-0000-7000-8000-000000000401',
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

function serve() {
  server.use(
    http.get('*/api/v1/days/marks', () => HttpResponse.json([])),
    http.get('*/api/v1/days/:date', ({ params }) =>
      HttpResponse.json({ ...day, date: String(params.date) } satisfies Day),
    ),
    http.get('*/api/v1/foods', () => HttpResponse.json([])),
    http.get('*/api/v1/foods/:id', () => HttpResponse.json(arrozDetail)),
  );
}

/**
 * O `useBlocker` se registra no roteador em dois efeitos seguidos (chave, depois função): espera
 * eles rodarem antes de navegar, como um usuário real (que leva mais que um tick para sair).
 */
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));

/** Abre o fluxo e espera a busca e o guarda estarem prontos. */
async function ready() {
  const input = await screen.findByLabelText('Buscar alimento');
  await settle();
  return input;
}

const question = () => screen.findByRole('alertdialog', { name: 'Descartar o lote?' });

describe('DiscardGuard', () => {
  it('com 1 item, navegar para / abre "Descartar o lote?"; "Continuar" permanece', async () => {
    seedBatch();
    serve();
    const { router } = renderWithSession(SEARCH);
    await ready();

    await act(() => router.navigate(`/?d=${DATE}`));
    await question();
    expect(router.state.location.pathname).toBe(`/refeicao/${MEAL_ID}/buscar`);
    const keep = screen.getByRole('button', { name: 'Continuar' });
    expect(document.activeElement).toBe(keep);

    fireEvent.click(keep);
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(router.state.location.pathname).toBe(`/refeicao/${MEAL_ID}/buscar`);
    expect(localStorage.getItem(STORAGE_KEY)).not.toBeNull();
  });

  it('"Descartar" navega e limpa o localStorage', async () => {
    seedBatch();
    serve();
    const { router } = renderWithSession(SEARCH);
    await ready();

    await act(() => router.navigate(`/?d=${DATE}`));
    await question();
    fireEvent.click(screen.getByRole('button', { name: 'Descartar' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('ir da busca para novo-alimento (e para o lote) não abre a pergunta', async () => {
    seedBatch();
    serve();
    const { router } = renderWithSession(SEARCH);
    await ready();

    await act(() => router.navigate(`/refeicao/${MEAL_ID}/novo-alimento?nome=bolo&d=${DATE}`));
    expect(router.state.location.pathname).toBe(`/refeicao/${MEAL_ID}/novo-alimento`);
    await act(() => router.navigate(`/refeicao/${MEAL_ID}/lote?d=${DATE}`));
    expect(router.state.location.pathname).toBe(`/refeicao/${MEAL_ID}/lote`);
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('sem itens, sair do fluxo não pergunta nada', async () => {
    serve();
    const { router } = renderWithSession(SEARCH);
    await ready();
    await act(() => router.navigate(`/?d=${DATE}`));
    expect(router.state.location.pathname).toBe('/');
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('Esc com itens (mesmo com o foco num campo) pergunta antes de sair', async () => {
    seedBatch();
    serve();
    const { router } = renderWithSession(SEARCH);
    const input = await ready();
    input.focus();
    fireEvent.change(input, { target: { value: 'arroz' } });

    fireEvent.keyDown(input, { key: 'Escape' });
    await question();
    expect(router.state.location.pathname).toBe(`/refeicao/${MEAL_ID}/buscar`);

    // Esc na própria pergunta equivale a "Continuar".
    fireEvent.keyDown(screen.getByRole('button', { name: 'Continuar' }), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(router.state.location.pathname).toBe(`/refeicao/${MEAL_ID}/buscar`);
    expect((screen.getByLabelText('Buscar alimento') as HTMLInputElement).value).toBe('arroz');
  });

  it('no desktop, fechar o diálogo com itens pergunta; "Continuar" devolve o foco', async () => {
    setViewportWidth(1280);
    seedBatch();
    serve();
    const { router } = renderWithSession(SEARCH);
    await ready();

    const close = screen.getByRole('button', { name: 'Fechar' });
    close.focus();
    fireEvent.click(close);
    await question();
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(router.state.location.pathname).toBe(`/refeicao/${MEAL_ID}/buscar`);

    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(document.activeElement).toBe(close);
    expect(router.state.location.pathname).toBe(`/refeicao/${MEAL_ID}/buscar`);

    fireEvent.keyDown(screen.getByLabelText('Buscar alimento'), { key: 'Escape' });
    await question();
    fireEvent.click(screen.getByRole('button', { name: 'Descartar' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });
});
