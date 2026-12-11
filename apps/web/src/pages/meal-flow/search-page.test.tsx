import { onlineManager } from '@tanstack/react-query';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { Day, FoodListItem } from '@vega/domain';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatKcal } from '~/lib/format';
import { arroz, arrozDetail, DATE, day, FOOD_ID, MEAL_ID } from '~/test/fixtures';
import { deferred } from '~/test/query';
import { renderWithSession } from '~/test/render-with-session';
import { server } from '~/test/server';
import { setViewportWidth } from '~/test/setup';

const PATH = `/refeicao/${MEAL_ID}/buscar?d=${DATE}`;
const OWN_ID = '0193f0a0-0000-7000-8000-000000000102';
const own: FoodListItem = {
  id: OWN_ID,
  name: 'Bolo da vó',
  emoji: '🍰',
  kcal: 350,
  isFavorite: true,
  isOwn: true,
};

function serve(results: (url: URL) => FoodListItem[] = () => [arroz, own]) {
  const searches: string[] = [];
  const favorites: string[] = [];
  server.use(
    http.get('*/api/v1/days/marks', () => HttpResponse.json([])),
    http.get('*/api/v1/days/:date', ({ params }) =>
      HttpResponse.json({ ...day, date: String(params.date) } satisfies Day),
    ),
    http.get('*/api/v1/foods', ({ request }) => {
      const url = new URL(request.url);
      searches.push(url.search);
      return HttpResponse.json(results(url));
    }),
    http.get('*/api/v1/foods/:id', () => HttpResponse.json(arrozDetail)),
    http.put('*/api/v1/foods/:id/favorite', ({ params }) => {
      favorites.push(String(params.id));
      return new HttpResponse(null, { status: 204 });
    }),
  );
  return { searches, favorites };
}

afterEach(() => {
  vi.restoreAllMocks();
  onlineManager.setOnline(true);
});

describe('Busca', () => {
  it('antes de buscar, "Criar novo alimento" já abre o cadastro dentro do fluxo', async () => {
    serve(() => []);
    const { router } = renderWithSession(PATH);
    const create = await screen.findByRole('link', { name: 'Criar novo alimento' });
    expect(create.getAttribute('href')).toBe(`/refeicao/${MEAL_ID}/novo-alimento?d=${DATE}`);

    fireEvent.click(create);
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`/refeicao/${MEAL_ID}/novo-alimento`),
    );
    expect(router.state.location.search).toBe(`?d=${DATE}`);
  });

  it('com texto no campo, "Criar novo alimento" leva esse nome sem esperar a busca', async () => {
    const gate = deferred();
    const searches = serve(() => [arroz]).searches;
    server.use(
      http.get('*/api/v1/foods', async ({ request }) => {
        const url = new URL(request.url);
        searches.push(url.search);
        if (url.searchParams.get('q') === 'xyzwk') await gate.promise;
        return HttpResponse.json([arroz]);
      }),
    );
    const { router } = renderWithSession(PATH);
    const input = await screen.findByLabelText('Buscar alimento');
    const create = screen.getByRole('link', { name: 'Criar novo alimento' });

    fireEvent.change(input, { target: { value: 'xyzw' } });
    expect(create.getAttribute('href')).toBe(
      `/refeicao/${MEAL_ID}/novo-alimento?nome=xyzw&d=${DATE}`,
    );

    // O nome acompanha o campo na hora, mesmo com a busca do termo novo ainda no ar.
    fireEvent.change(input, { target: { value: 'xyzwk' } });
    expect(create.getAttribute('href')).toBe(
      `/refeicao/${MEAL_ID}/novo-alimento?nome=xyzwk&d=${DATE}`,
    );
    await waitFor(() => expect(searches).toContain('?q=xyzwk'));
    expect(screen.getByRole('link', { name: 'Criar novo alimento' }).getAttribute('href')).toBe(
      `/refeicao/${MEAL_ID}/novo-alimento?nome=xyzwk&d=${DATE}`,
    );

    gate.resolve();
    await screen.findByRole('list', { name: 'Resultados' });
    fireEvent.click(screen.getByRole('link', { name: 'Criar novo alimento' }));
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`/refeicao/${MEAL_ID}/novo-alimento`),
    );
    expect(router.state.location.search).toBe(`?nome=xyzwk&d=${DATE}`);
  });

  it('digitar 5 letras atualiza a URL no máximo uma vez, depois da espera', async () => {
    serve();
    const { router } = renderWithSession(PATH);
    const input = await screen.findByLabelText('Buscar alimento');
    const seen: string[] = [];
    let last = router.state.location.search;
    const unsubscribe = router.subscribe((state) => {
      if (state.location.search !== last) {
        last = state.location.search;
        seen.push(last);
      }
    });
    for (const value of ['a', 'ar', 'arr', 'arro', 'arroz']) {
      fireEvent.change(input, { target: { value } });
    }
    expect(seen).toEqual([]);
    await waitFor(() => expect(seen).toEqual([`?d=${DATE}&q=arroz`]));
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(seen).toEqual([`?d=${DATE}&q=arroz`]);
    unsubscribe();
  });

  it('lista emoji, nome, kcal por 100 g, selo "Meu"; escolher abre a porção', async () => {
    const { searches } = serve();
    const { router } = renderWithSession(PATH);
    fireEvent.change(await screen.findByLabelText('Buscar alimento'), {
      target: { value: 'ar' },
    });

    const list = await screen.findByRole('list', { name: 'Resultados' });
    expect(searches.at(-1)).toBe('?q=ar');
    expect(within(list).getByText(`${formatKcal(128)} / 100 g`)).toBeTruthy();
    expect(within(list).getByText('Meu')).toBeTruthy();
    expect(within(list).getByRole('button', { name: 'Favoritar Arroz branco cozido' })).toBeTruthy();
    expect(
      within(list).getByRole('button', { name: 'Remover dos favoritos: Bolo da vó' }),
    ).toBeTruthy();

    fireEvent.click(within(list).getByRole('link', { name: /Arroz branco cozido/ }));
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`/refeicao/${MEAL_ID}/alimento/${FOOD_ID}`),
    );
    expect(router.state.location.search).toBe(`?d=${DATE}`);
  });

  it('o termo fica na URL: voltar para a busca mostra o mesmo termo e resultados', async () => {
    const { searches } = serve();
    const { router } = renderWithSession(PATH);
    fireEvent.change(await screen.findByLabelText('Buscar alimento'), {
      target: { value: 'ar' },
    });
    await waitFor(() => expect(router.state.location.search).toBe(`?d=${DATE}&q=ar`));
    await screen.findByRole('list', { name: 'Resultados' });

    await router.navigate(`/refeicao/${MEAL_ID}/alimento/${FOOD_ID}?d=${DATE}`);
    await screen.findByRole('button', { name: 'ADICIONAR' });
    await router.navigate(-1);
    const input = (await screen.findByLabelText('Buscar alimento')) as HTMLInputElement;
    expect(input.value).toBe('ar');
    expect(searches.every((search) => search === '?q=ar')).toBe(true);
  });

  it('focar um item pré-carrega o alimento', async () => {
    serve();
    const { client } = renderWithSession(PATH);
    fireEvent.change(await screen.findByLabelText('Buscar alimento'), {
      target: { value: 'ar' },
    });
    const list = await screen.findByRole('list', { name: 'Resultados' });
    fireEvent.focus(within(list).getByRole('link', { name: /Arroz branco cozido/ }));
    await waitFor(() => expect(client.getQueryData(['food', FOOD_ID])).toEqual(arrozDetail));
  });

  it('o filtro Favoritos busca só os favoritos e a estrela favorita', async () => {
    const { searches, favorites } = serve();
    renderWithSession(PATH);
    fireEvent.click(await screen.findByRole('button', { name: 'Favoritos' }));
    expect(screen.getByRole('button', { name: 'Favoritos' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    await screen.findByRole('list', { name: 'Resultados' });
    expect(searches.at(-1)).toBe('?favorites=true');

    fireEvent.click(screen.getByRole('button', { name: 'Favoritar Arroz branco cozido' }));
    await waitFor(() => expect(favorites).toEqual([FOOD_ID]));
  });

  it('offline, a estrela fica desabilitada', async () => {
    serve();
    renderWithSession(PATH);
    fireEvent.change(await screen.findByLabelText('Buscar alimento'), {
      target: { value: 'ar' },
    });
    const star = await screen.findByRole('button', { name: 'Favoritar Arroz branco cozido' });
    vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false);
    fireEvent(window, new Event('offline'));
    await waitFor(() => expect((star as HTMLButtonElement).disabled).toBe(true));
  });
});

describe('Fluxo da refeição: apresentação', () => {
  it('no desktop abre um diálogo sobre a Home, com um único h1', async () => {
    setViewportWidth(1280);
    serve();
    renderWithSession(PATH);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('heading', { level: 2, name: 'Adicionar alimento' })).toBeTruthy();
    expect(within(dialog).getByLabelText('Buscar alimento')).toBeTruthy();
    expect(within(dialog).getByRole('link', { name: 'Criar novo alimento' })).toBeTruthy();
    const h1 = document.querySelectorAll('h1');
    expect(h1).toHaveLength(1);
    expect(h1[0]?.textContent).toBe('VEGA');
    expect(dialog.contains(h1[0]!)).toBe(false);
  });

  it('no desktop, fechar o diálogo volta para a Home do dia', async () => {
    setViewportWidth(1280);
    serve();
    const { router } = renderWithSession(PATH);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getAllByRole('button', { name: 'Fechar' })).toHaveLength(1);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Fechar' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(router.state.location.search).toBe(`?d=${DATE}`);
  });

  it('sem rascunho não oferece "Voltar ao lote"; com itens, voltar retorna ao lote', async () => {
    serve();
    const { router, unmount } = renderWithSession(PATH);
    await screen.findByRole('heading', { level: 2, name: 'Adicionar alimento' });
    expect(screen.queryByRole('button', { name: 'Voltar ao lote' })).toBeNull();
    unmount();

    localStorage.setItem(
      `vega:batch:${DATE}:${MEAL_ID}`,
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
    const second = renderWithSession(PATH);
    const back = await screen.findByRole('button', { name: 'Voltar ao lote' });
    fireEvent.click(back);
    await waitFor(() =>
      expect(second.router.state.location.pathname).toBe(`/refeicao/${MEAL_ID}/lote`),
    );
    expect(second.router.state.location.search).toBe(`?d=${DATE}`);
    expect(router.state.location.pathname).toBe(`/refeicao/${MEAL_ID}/buscar`);
  });

  it('no celular abre em tela cheia, sem diálogo e sem a barra de abas; Esc volta para a Home', async () => {
    serve();
    const { router } = renderWithSession(PATH);
    const panel = await screen.findByRole('region', { name: 'Adicionar alimento' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(within(panel).getByLabelText('Buscar alimento')).toBeTruthy();
    expect(within(panel).getByRole('link', { name: 'Criar novo alimento' })).toBeTruthy();
    expect(screen.queryByRole('navigation', { name: 'Barra de abas' })).toBeNull();
    expect(document.querySelectorAll('h1')).toHaveLength(1);
    await waitFor(() =>
      expect(document.activeElement).toBe(
        within(panel).getByRole('heading', { level: 2, name: 'Adicionar alimento' }),
      ),
    );

    expect(document.body.style.overflow).toBe('hidden');

    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(router.state.location.search).toBe(`?d=${DATE}`);
    expect(screen.getByRole('navigation', { name: 'Barra de abas' })).toBeTruthy();
    expect(document.body.style.overflow).toBe('');
  });
});
