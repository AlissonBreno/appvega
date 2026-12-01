import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { Day, Entry } from '@vega/domain';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { arrozDetail, DATE, day, ENTRY_A } from '~/test/fixtures';
import { renderWithSession } from '~/test/render-with-session';
import { server } from '~/test/server';

const PATH = `/registro/${ENTRY_A}?d=${DATE}`;
const frozen = { kcal: 394, carbG: 80, proteinG: 6, fatG: 4 };

/** O registro guarda 394 kcal/100 g; o alimento hoje tem 999 (não pode aparecer). */
const dayWithFrozen: Day = {
  ...day,
  meals: day.meals.map((meal) => ({
    ...meal,
    entries: meal.entries.map((entry) =>
      entry.id === ENTRY_A
        ? { ...entry, foodName: 'Biscoito', foodEmoji: '🍪', grams: 50, per100: frozen, kcal: 197 }
        : entry,
    ),
  })),
};

function serve() {
  const patches: unknown[] = [];
  server.use(
    http.get('*/api/v1/days/:date', ({ params }) =>
      HttpResponse.json(
        params.date === DATE ? dayWithFrozen : { ...dayWithFrozen, date: String(params.date) },
      ),
    ),
    http.get('*/api/v1/foods/:id', () => HttpResponse.json({ ...arrozDetail, kcal: 999 })),
    http.patch('*/api/v1/entries/:id', async ({ request, params }) => {
      const body = (await request.json()) as { grams: number };
      patches.push({ id: params.id, ...body });
      const entry = dayWithFrozen.meals[0]!.entries[0]!;
      return HttpResponse.json({ ...entry, grams: body.grams } satisfies Entry);
    }),
  );
  return patches;
}

describe('Editar registro', () => {
  it('usa o per100 congelado do registro (394), não o alimento atual (999)', async () => {
    const patches = serve();
    const { router } = renderWithSession(PATH);

    expect(await screen.findByRole('heading', { level: 1, name: /Biscoito/ })).toBeTruthy();
    expect(screen.getByRole('main')).toBeTruthy();
    const input = screen.getByLabelText('Quantidade em gramas') as HTMLInputElement;
    expect(input.value).toBe('50');

    fireEvent.change(input, { target: { value: '80' } });
    const preview = screen.getByRole('region', { name: 'Na porção' });
    expect(within(preview).getByText('315,2 kcal')).toBeTruthy();
    expect(screen.queryByText(/999/)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(router.state.location.search).toBe(`?d=${DATE}`);
    expect(patches).toEqual([{ id: ENTRY_A, grams: 80 }]);
  });

  it('registro que não está no dia mostra "Registro não encontrado"', async () => {
    serve();
    renderWithSession(`/registro/nao-existe?d=${DATE}`);
    expect(await screen.findByRole('heading', { level: 1, name: 'Registro não encontrado' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Voltar ao dia' }).getAttribute('href')).toBe(
      `/?d=${DATE}`,
    );
  });

  it('gramas fora de 1–5000 desabilitam "Salvar"', async () => {
    serve();
    renderWithSession(PATH);
    await screen.findByRole('heading', { level: 1, name: /Biscoito/ });
    fireEvent.change(screen.getByLabelText('Quantidade em gramas'), { target: { value: '0' } });
    expect((screen.getByRole('button', { name: 'Salvar' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('Informe entre 1 g e 5.000 g')).toBeTruthy();
  });
});
