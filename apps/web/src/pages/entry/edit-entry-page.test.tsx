import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { Day, Entry } from '@vega/domain';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { arrozDetail, DATE, day, ENTRY_A } from '~/test/fixtures';
import { renderWithSession } from '~/test/render-with-session';
import { server } from '~/test/server';
import { setViewportWidth } from '~/test/setup';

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
    http.get('*/api/v1/days/marks', () => HttpResponse.json([])),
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
  it('no celular, usa o per100 congelado (394), mostra "SALVAR NA REFEIÇÃO" e envia PATCH', async () => {
    const patches = serve();
    const { router } = renderWithSession(PATH);

    const panel = await screen.findByRole('region', { name: 'Adicionando em' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('navigation', { name: 'Barra de abas' })).toBeNull();
    expect(within(panel).getByRole('heading', { level: 3, name: /Biscoito/ })).toBeTruthy();
    const input = within(panel).getByLabelText('Quantidade em gramas') as HTMLInputElement;
    expect(input.value).toBe('50');

    fireEvent.change(input, { target: { value: '80' } });
    const preview = within(panel).getByRole('region', { name: 'Na porção' });
    expect(within(preview).getByText('315,2')).toBeTruthy();
    expect(screen.queryByText(/999/)).toBeNull();

    // Tabela Nutricional recolhida traz o mesmo conjunto de 6 itens da tela de adição.
    expect(screen.queryByRole('table', { name: 'Tabela Nutricional' })).toBeNull();
    fireEvent.click(within(panel).getByRole('button', { name: 'Tabela Nutricional' }));
    const table = await within(panel).findByRole('table', { name: 'Tabela Nutricional' });
    expect(
      within(table)
        .getAllByRole('rowheader')
        .map((cell) => cell.textContent),
    ).toEqual(['Umidade', 'Colesterol', 'Fibra alimentar', 'Cinzas', 'Cálcio', 'Magnésio']);
    await waitFor(() => expect(within(table).getByText('1,3 g')).toBeTruthy());
    expect(screen.queryByText(/999/)).toBeNull();

    fireEvent.click(within(panel).getByRole('button', { name: 'SALVAR NA REFEIÇÃO' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(router.state.location.search).toBe(`?d=${DATE}`);
    expect(patches).toEqual([{ id: ENTRY_A, grams: 80 }]);
  });

  it('no desktop, abre em diálogo sobre a Home, mostra "SALVAR NA REFEIÇÃO" e envia o mesmo PATCH', async () => {
    setViewportWidth(1280);
    const patches = serve();
    const { router } = renderWithSession(PATH);

    const dialog = await screen.findByRole('dialog', { name: 'Adicionando em' });
    expect(within(dialog).getByRole('heading', { level: 3, name: /Biscoito/ })).toBeTruthy();
    const h1 = document.querySelectorAll('h1');
    expect(h1).toHaveLength(1);
    expect(h1[0]?.textContent).toBe('VEGA');
    expect(dialog.contains(h1[0]!)).toBe(false);

    const input = within(dialog).getByLabelText('Quantidade em gramas') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '120' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'SALVAR NA REFEIÇÃO' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(router.state.location.search).toBe(`?d=${DATE}`);
    expect(patches).toEqual([{ id: ENTRY_A, grams: 120 }]);
  });

  it('registro que não está no dia mostra "Registro não encontrado"', async () => {
    serve();
    renderWithSession(`/registro/nao-existe?d=${DATE}`);
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Registro não encontrado' }),
    ).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Voltar ao dia' }).getAttribute('href')).toBe(
      `/?d=${DATE}`,
    );
  });

  it('gramas fora de 1–5000 desabilitam "SALVAR NA REFEIÇÃO"', async () => {
    serve();
    renderWithSession(PATH);
    await screen.findByRole('heading', { level: 3, name: /Biscoito/ });
    fireEvent.change(screen.getByLabelText('Quantidade em gramas'), { target: { value: '0' } });
    expect(
      (screen.getByRole('button', { name: 'SALVAR NA REFEIÇÃO' }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(screen.getByText('Informe entre 1 g e 5.000 g')).toBeTruthy();
  });
});
