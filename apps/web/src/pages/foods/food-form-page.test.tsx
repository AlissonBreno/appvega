import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { Day, FoodDetail, UpsertFoodBody } from '@vega/domain';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { arrozDetail, DATE, day, FOOD_ID, MEAL_ID } from '~/test/fixtures';
import { renderWithSession } from '~/test/render-with-session';
import { server } from '~/test/server';

const OWN_ID = '0193f0a0-0000-7000-8000-000000000102';
const NEW_ID = '0193f0a0-0000-7000-8000-000000000103';
const STORAGE_KEY = `vega:batch:${DATE}:${MEAL_ID}`;

const hoursFromNow = (hours: number) => new Date(Date.now() + hours * 60 * 60 * 1000).toISOString();

const quotaBody = (used: number, resetsAt = hoursFromNow(12)) => ({ used, limit: 10, resetsAt });

const limitPhrase = (caption: string) =>
  `Você atingiu o limite de pesquisas de hoje. ${caption}. Dá para preencher os campos à mão.`;

const bolo: FoodDetail = {
  id: OWN_ID,
  name: 'Bolo da vó',
  emoji: '🍰',
  kcal: 350,
  carbG: 50,
  proteinG: 5,
  fatG: 14,
  fiberG: 1.5,
  nutrients: { sodium: 120 },
  isFavorite: false,
  isOwn: true,
  source: 'user',
  category: null,
};

type Calls = {
  posts: UpsertFoodBody[];
  patches: { id: string; body: UpsertFoodBody }[];
  deletes: string[];
  lookups: { name: string }[];
};

function serve(): Calls {
  const calls: Calls = { posts: [], patches: [], deletes: [], lookups: [] };
  server.use(
    http.get('*/api/v1/days/marks', () => HttpResponse.json([])),
    http.get('*/api/v1/days/:date', ({ params }) =>
      HttpResponse.json({ ...day, date: String(params.date) } satisfies Day),
    ),
    http.get('*/api/v1/me/goals', () =>
      HttpResponse.json({
        effectiveFrom: DATE,
        kcal: 2000,
        carbG: 250,
        proteinG: 100,
        fatG: 67,
        source: 'manual',
      }),
    ),
    http.get('*/api/v1/foods', () => HttpResponse.json([])),
    http.get('*/api/v1/foods/nutrient-lookup-quota', () => HttpResponse.json(quotaBody(0))),
    http.get('*/api/v1/foods/emoji-suggestion', ({ request }) => {
      const name = new URL(request.url).searchParams.get('name') ?? '';
      return HttpResponse.json({ emoji: /banana/i.test(name) ? '🍌' : '🍽️' });
    }),
    http.get('*/api/v1/foods/:id', ({ params }) => {
      if (params.id === OWN_ID) return HttpResponse.json(bolo);
      if (params.id === FOOD_ID) return HttpResponse.json(arrozDetail);
      return HttpResponse.json(
        { error: { code: 'NOT_FOUND', message: 'Alimento não encontrado' } },
        { status: 404 },
      );
    }),
    http.post('*/api/v1/foods/nutrient-lookup', async ({ request }) => {
      calls.lookups.push((await request.json()) as { name: string });
      return HttpResponse.json({
        emoji: '🍞',
        kcal: 300,
        carbG: 58.7,
        proteinG: 8,
        fatG: 3.1,
        fiberG: 2.3,
        nutrients: {
          calcium: 16,
          iron: null,
          sodium: 648,
          potassium: null,
          magnesium: null,
          cholesterol: null,
        },
      });
    }),
    http.post('*/api/v1/foods', async ({ request }) => {
      const body = (await request.json()) as UpsertFoodBody;
      calls.posts.push(body);
      return HttpResponse.json({
        ...bolo,
        ...body,
        id: NEW_ID,
        fiberG: body.fiberG ?? null,
        nutrients: body.nutrients ?? {},
      } satisfies FoodDetail);
    }),
    http.patch('*/api/v1/foods/:id', async ({ request, params }) => {
      const body = (await request.json()) as UpsertFoodBody;
      calls.patches.push({ id: String(params.id), body });
      return HttpResponse.json({
        ...bolo,
        ...body,
        fiberG: body.fiberG ?? null,
        nutrients: body.nutrients ?? {},
      } satisfies FoodDetail);
    }),
    http.delete('*/api/v1/foods/:id', ({ params }) => {
      calls.deletes.push(String(params.id));
      return new HttpResponse(null, { status: 204 });
    }),
  );
  return calls;
}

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

/** Espera os efeitos (o `useBlocker` do fluxo se registra em dois efeitos seguidos). */
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));

const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const type = (label: string, value: string) =>
  fireEvent.change(field(label), { target: { value } });

function fillMacros(values: { kcal: string; carb: string; protein: string; fat: string }) {
  type('Calorias (kcal)', values.kcal);
  type('Carboidratos (g)', values.carb);
  type('Proteínas (g)', values.protein);
  type('Gorduras (g)', values.fat);
}

describe('Alimento próprio', () => {
  it('"Banana prata" ao perder o foco sugere 🍌', async () => {
    serve();
    renderWithSession('/alimentos/novo');
    await screen.findByRole('heading', { level: 1, name: 'Novo alimento' });

    const name = field('Nome');
    fireEvent.focus(name);
    type('Nome', 'Banana prata');
    fireEvent.blur(name);
    await waitFor(() => expect(field('Emoji').value).toBe('🍌'));
  });

  it('a sugestão que chega oferece "Usar 🍌" (sem perder o foco) e aplica ao tocar', async () => {
    serve();
    renderWithSession('/alimentos/novo');
    await screen.findByRole('heading', { level: 1, name: 'Novo alimento' });

    type('Emoji', '🍓');
    type('Nome', 'Banana prata');
    const use = await screen.findByRole('button', { name: 'Usar o emoji sugerido 🍌' });
    fireEvent.click(use);
    expect(field('Emoji').value).toBe('🍌');
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /Usar o emoji sugerido/ })).toBeNull(),
    );
  });

  it('emoji em branco ao salvar usa a sugestão do nome (e a dica diz qual)', async () => {
    const calls = serve();
    renderWithSession('/alimentos/novo');
    await screen.findByRole('heading', { level: 1, name: 'Novo alimento' });

    // Sem perder o foco do nome: o emoji continua em branco.
    type('Nome', 'Banana prata');
    expect(await screen.findByText('Um emoji. Em branco, usamos 🍌.')).toBeTruthy();
    expect(field('Emoji').value).toBe('');
    fillMacros({ kcal: '98', carb: '26', protein: '1,3', fat: '0,1' });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(calls.posts).toHaveLength(1));
    expect(calls.posts[0]?.emoji).toBe('🍌');
  });

  it('nome já preenchido (?nome=) recebe a sugestão sem precisar perder o foco', async () => {
    serve();
    renderWithSession('/alimentos/novo?nome=Banana%20prata');
    await screen.findByRole('heading', { level: 1, name: 'Novo alimento' });
    expect(field('Nome').value).toBe('Banana prata');
    await waitFor(() => expect(field('Emoji').value).toBe('🍌'));
  });

  it('um emoji já escolhido pelo usuário não é sobrescrito pela sugestão', async () => {
    serve();
    renderWithSession('/alimentos/novo');
    await screen.findByRole('heading', { level: 1, name: 'Novo alimento' });

    type('Emoji', '🍓');
    const name = field('Nome');
    fireEvent.focus(name);
    type('Nome', 'Banana prata');
    fireEvent.blur(name);
    // Dá tempo para a sugestão (com a espera de 250 ms) chegar e não ser aplicada.
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 600)));
    expect(field('Emoji').value).toBe('🍓');
  });

  it('kcal 139 com C68/P8/G19 avisa da plausibilidade e ainda permite salvar', async () => {
    const calls = serve();
    const { router } = renderWithSession('/alimentos/novo');
    await screen.findByRole('heading', { level: 1, name: 'Novo alimento' });

    type('Nome', 'Granola');
    type('Emoji', '🥣');
    fillMacros({ kcal: '139', carb: '68', protein: '8', fat: '19' });

    const warning = await screen.findByText(/não batem com os macros/i);
    expect(warning.closest('[role="status"]')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(calls.posts).toHaveLength(1));
    expect(calls.posts[0]).toEqual({
      name: 'Granola',
      emoji: '🥣',
      kcal: 139,
      carbG: 68,
      proteinG: 8,
      fatG: 19,
    });
    // Aberto direto (sem histórico): volta para a Home.
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
  });

  it('valor negativo bloqueia o envio, com a mensagem no próprio campo', async () => {
    const calls = serve();
    renderWithSession('/alimentos/novo');
    await screen.findByRole('heading', { level: 1, name: 'Novo alimento' });

    type('Nome', 'Pão de queijo');
    type('Emoji', '🧀');
    fillMacros({ kcal: '-5', carb: '34,2', protein: '5', fat: '12' });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    const kcal = field('Calorias (kcal)');
    await waitFor(() => expect(kcal.getAttribute('aria-invalid')).toBe('true'));
    const describedBy = kcal.getAttribute('aria-describedby') ?? '';
    const message = describedBy
      .split(' ')
      .map((id) => document.getElementById(id)?.textContent ?? '')
      .join(' ');
    expect(message).toMatch(/negativ/i);
    expect(calls.posts).toHaveLength(0);
  });

  it('valores acima do limite por 100 g (kcal 900, gramas 100) mostram erro no campo', async () => {
    const calls = serve();
    renderWithSession('/alimentos/novo');
    await screen.findByRole('heading', { level: 1, name: 'Novo alimento' });

    type('Nome', 'Óleo');
    fillMacros({ kcal: '901', carb: '0', protein: '0', fat: '100,5' });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(field('Calorias (kcal)').getAttribute('aria-invalid')).toBe('true'));
    expect(field('Gorduras (g)').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByText('Máximo de 900 kcal')).toBeTruthy();
    expect(screen.getByText('Máximo de 100 g')).toBeTruthy();
    expect(calls.posts).toHaveLength(0);
  });

  it('no fluxo, salvar volta para a busca (com ?d= e o nome) sem perguntar sobre o lote', async () => {
    seedBatch();
    const calls = serve();
    const { router } = renderWithSession(
      `/refeicao/${MEAL_ID}/novo-alimento?nome=Banana%20prata&d=${DATE}`,
    );
    await screen.findByRole('heading', { level: 2, name: 'Novo alimento' });
    expect(screen.queryByRole('heading', { level: 1, name: 'Novo alimento' })).toBeNull();
    await settle();

    expect(field('Nome').value).toBe('Banana prata');
    type('Emoji', '🍌');
    fillMacros({ kcal: '98', carb: '26', protein: '1,3', fat: '0,1' });
    // Micronutrientes: seção fechada por padrão.
    const toggle = screen.getByText('Micronutrientes (opcional)');
    const details = toggle.closest('details')!;
    expect(details.open).toBe(false);
    fireEvent.click(toggle);
    details.open = true;
    type('Potássio (mg)', '376');

    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(router.state.location.pathname).toBe(`/refeicao/${MEAL_ID}/buscar`));
    const search = new URLSearchParams(router.state.location.search);
    expect(search.get('d')).toBe(DATE);
    expect(search.get('q')).toBe('Banana prata');
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(calls.posts[0]).toEqual({
      name: 'Banana prata',
      emoji: '🍌',
      kcal: 98,
      carbG: 26,
      proteinG: 1.3,
      fatG: 0.1,
      nutrients: { potassium: 376 },
    });
    expect(localStorage.getItem(STORAGE_KEY)).not.toBeNull();
  });

  it('Preencher com IA copia a resposta para os campos e o botão não repete', async () => {
    const calls = serve();
    renderWithSession('/alimentos/novo');
    const fill = await screen.findByRole('button', { name: 'Preencher com IA' });
    expect((fill as HTMLButtonElement).disabled).toBe(true);

    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Pão francês' } });
    expect((fill as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(fill);

    expect(await screen.findByDisplayValue('300')).toBeTruthy();
    expect(screen.getByLabelText('Carboidratos (g)')).toHaveProperty('value', '58,7');
    expect(screen.getByLabelText('Sódio (mg)')).toHaveProperty('value', '648');
    expect(screen.getByLabelText('Ferro (mg)')).toHaveProperty('value', '');
    expect((screen.getByLabelText('Emoji') as HTMLInputElement).value).toBe('🍞');
    expect(calls.lookups).toEqual([{ name: 'Pão francês' }]);
    expect((screen.getByRole('button', { name: 'Preenchido com IA' }) as HTMLButtonElement).disabled).toBe(true);

    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Outro nome' } });
    expect((screen.getByRole('button', { name: 'Preenchido com IA' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('sem tabela desativa Preencher com IA até o nome mudar', async () => {
    serve();
    server.use(
      http.post('*/api/v1/foods/nutrient-lookup', () =>
        HttpResponse.json(
          {
            error: {
              code: 'NOT_FOUND',
              message: 'Não encontrei uma tabela nutricional para esse nome.',
            },
          },
          { status: 404 },
        ),
      ),
    );
    renderWithSession('/alimentos/novo');
    const fill = await screen.findByRole('button', { name: 'Preencher com IA' });
    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'xyz' } });
    fireEvent.click(fill);

    expect(await screen.findByRole('alert')).toHaveProperty(
      'textContent',
      'Não encontrei uma tabela nutricional para esse nome.',
    );
    expect(field('Calorias (kcal)').value).toBe('');
    expect((screen.getByRole('button', { name: 'Preencher com IA' }) as HTMLButtonElement).disabled).toBe(true);

    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'xyz2' } });
    expect((screen.getByRole('button', { name: 'Preencher com IA' }) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.queryByRole('alert')).toBeNull();

    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'xyz' } });
    expect((screen.getByRole('button', { name: 'Preencher com IA' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('no limite Preencher com IA nasce desativado e o nome não libera', async () => {
    serve();
    server.use(
      http.get('*/api/v1/foods/nutrient-lookup-quota', () => HttpResponse.json(quotaBody(10))),
    );
    renderWithSession('/alimentos/novo');
    const fill = await screen.findByRole('button', { name: 'Preencher com IA' });

    expect(await screen.findByRole('alert')).toHaveProperty(
      'textContent',
      limitPhrase('10 de 10 (em 12 h)'),
    );
    expect((fill as HTMLButtonElement).disabled).toBe(true);

    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Pão francês' } });
    expect((screen.getByRole('button', { name: 'Preencher com IA' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('falha ao ler a cota não trava Preencher com IA', async () => {
    serve();
    let reads = 0;
    server.use(
      http.get('*/api/v1/foods/nutrient-lookup-quota', () => {
        reads += 1;
        return HttpResponse.json({ error: { code: 'INTERNAL', message: 'falhou' } }, { status: 500 });
      }),
    );
    renderWithSession('/alimentos/novo');
    const fill = await screen.findByRole('button', { name: 'Preencher com IA' });
    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'banana' } });

    await waitFor(() => expect(reads).toBe(3), { timeout: 6000 });
    expect((fill as HTMLButtonElement).disabled).toBe(false);
    expect(screen.queryByText(/limite de pesquisas/)).toBeNull();
  }, 10_000);

  it('um 429 relê a cota e trava Preencher com IA', async () => {
    let used = 0;
    serve();
    server.use(
      http.get('*/api/v1/foods/nutrient-lookup-quota', () => HttpResponse.json(quotaBody(used))),
      http.post('*/api/v1/foods/nutrient-lookup', () => {
        used = 10;
        return HttpResponse.json(
          {
            error: {
              code: 'TOO_MANY_REQUESTS',
              message: 'Você atingiu o limite de pesquisas de hoje. Dá para preencher os campos à mão.',
            },
          },
          { status: 429 },
        );
      }),
    );
    renderWithSession('/alimentos/novo');
    const fill = await screen.findByRole('button', { name: 'Preencher com IA' });
    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Pão francês' } });
    fireEvent.click(fill);

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveProperty('textContent', limitPhrase('10 de 10 (em 12 h)')),
    );
    expect((screen.getByRole('button', { name: 'Preencher com IA' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Outro nome' } });
    expect((screen.getByRole('button', { name: 'Preencher com IA' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('sem tabela e com cota sobrando, mudar o nome libera o botão', async () => {
    serve();
    server.use(
      http.get('*/api/v1/foods/nutrient-lookup-quota', () => HttpResponse.json(quotaBody(2))),
      http.post('*/api/v1/foods/nutrient-lookup', () =>
        HttpResponse.json(
          {
            error: {
              code: 'NOT_FOUND',
              message: 'Não encontrei uma tabela nutricional para esse nome.',
            },
          },
          { status: 404 },
        ),
      ),
    );
    renderWithSession('/alimentos/novo');
    const fill = await screen.findByRole('button', { name: 'Preencher com IA' });
    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'xyz' } });
    expect((fill as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(fill);

    expect(await screen.findByRole('alert')).toHaveProperty(
      'textContent',
      'Não encontrei uma tabela nutricional para esse nome.',
    );
    expect((screen.getByRole('button', { name: 'Preencher com IA' }) as HTMLButtonElement).disabled).toBe(true);

    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'xyz2' } });
    expect((screen.getByRole('button', { name: 'Preencher com IA' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('falha da pesquisa mantém Preencher com IA disponível', async () => {
    serve();
    server.use(
      http.post('*/api/v1/foods/nutrient-lookup', () =>
        HttpResponse.json(
          { error: { code: 'INTERNAL', message: 'Não foi possível pesquisar agora. Tente de novo.' } },
          { status: 500 },
        ),
      ),
    );
    renderWithSession('/alimentos/novo');
    const fill = await screen.findByRole('button', { name: 'Preencher com IA' });
    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'banana' } });
    fireEvent.click(fill);

    expect(await screen.findByRole('alert')).toHaveProperty(
      'textContent',
      'Não foi possível pesquisar agora. Tente de novo.',
    );
    expect((screen.getByRole('button', { name: 'Preencher com IA' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('editar carrega os valores do alimento e envia PATCH', async () => {
    const calls = serve();
    const { router } = renderWithSession(`/alimentos/${OWN_ID}`);
    await screen.findByRole('heading', { level: 1, name: 'Editar alimento' });
    // O título já aparece enquanto o alimento carrega; o formulário vem com os dados.
    await screen.findByLabelText('Nome');
    expect(screen.queryByRole('button', { name: 'Preencher com IA' })).toBeNull();

    expect(field('Nome').value).toBe('Bolo da vó');
    expect(field('Emoji').value).toBe('🍰');
    expect(field('Calorias (kcal)').value).toBe('350');
    expect(field('Fibras (g)').value).toBe('1,5');
    expect(field('Sódio (mg)').value).toBe('120');

    type('Calorias (kcal)', '360,5');
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(calls.patches).toHaveLength(1));
    expect(calls.patches[0]).toEqual({
      id: OWN_ID,
      body: {
        name: 'Bolo da vó',
        emoji: '🍰',
        kcal: 360.5,
        carbG: 50,
        proteinG: 5,
        fatG: 14,
        fiberG: 1.5,
        nutrients: { sodium: 120 },
      },
    });
    expect(calls.posts).toHaveLength(0);
    // Aberto direto (sem histórico): volta para a Home.
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
  });

  it('excluir pede confirmação na tela: "Cancelar" mantém, "Excluir" apaga', async () => {
    const calls = serve();
    const { router } = renderWithSession(`/alimentos/${OWN_ID}`);
    await screen.findByRole('heading', { level: 1, name: 'Editar alimento' });
    // O título já aparece enquanto o alimento carrega; o formulário vem com os dados.
    await screen.findByLabelText('Nome');

    fireEvent.click(screen.getByRole('button', { name: 'Excluir alimento' }));
    const confirm = await screen.findByRole('alertdialog', { name: 'Excluir este alimento?' });
    const cancel = within(confirm).getByRole('button', { name: 'Cancelar' });
    await waitFor(() => expect(document.activeElement).toBe(cancel));
    fireEvent.click(cancel);
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(calls.deletes).toHaveLength(0);
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Excluir alimento' })),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Excluir alimento' }));
    const again = await screen.findByRole('alertdialog', { name: 'Excluir este alimento?' });
    fireEvent.click(within(again).getByRole('button', { name: 'Excluir' }));
    await waitFor(() => expect(calls.deletes).toEqual([OWN_ID]));
    // Aberto direto (sem histórico): volta para a Home.
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
  });

  it('alimento da TACO não abre o formulário; id inexistente mostra "não encontrado"', async () => {
    serve();
    renderWithSession(`/alimentos/${FOOD_ID}`);
    expect(await screen.findByRole('heading', { level: 1, name: /Arroz branco cozido/ })).toBeTruthy();
    expect(screen.getByText(/não pode ser editado/i)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Salvar' })).toBeNull();

    serve();
    renderWithSession('/alimentos/0193f0a0-0000-7000-8000-000000000999');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Alimento não encontrado' }),
    ).toBeTruthy();
  });
});

describe('Alimento próprio: voltar e editar a partir da porção', () => {
  it('avulso com histórico: salvar volta para a tela anterior (navigate(-1))', async () => {
    const calls = serve();
    const { router } = renderWithSession('/perfil/refeicoes');
    await act(() => router.navigate(`/alimentos/${OWN_ID}`));
    await screen.findByLabelText('Nome');
    type('Calorias (kcal)', '360');
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(calls.patches).toHaveLength(1));
    await waitFor(() => expect(router.state.location.pathname).toBe('/perfil/refeicoes'));
  });

  it('porção: alimento próprio mostra "Editar alimento"; da TACO, não', async () => {
    serve();
    const { router } = renderWithSession(`/refeicao/${MEAL_ID}/alimento/${OWN_ID}?d=${DATE}`);
    const edit = await screen.findByRole('link', { name: 'Editar alimento' });
    expect(edit.getAttribute('href')).toBe(
      `/refeicao/${MEAL_ID}/editar-alimento/${OWN_ID}?d=${DATE}`,
    );

    await act(() => router.navigate(`/refeicao/${MEAL_ID}/alimento/${FOOD_ID}?d=${DATE}`));
    await screen.findByRole('heading', { level: 3, name: /Arroz branco cozido/ });
    expect(screen.queryByRole('link', { name: 'Editar alimento' })).toBeNull();
  });

  it('no fluxo, editar salva e volta para a porção do alimento sem perguntar sobre o lote', async () => {
    seedBatch();
    const calls = serve();
    const { router } = renderWithSession(
      `/refeicao/${MEAL_ID}/editar-alimento/${OWN_ID}?d=${DATE}`,
    );
    await screen.findByRole('heading', { level: 2, name: 'Editar alimento' });
    expect(screen.queryByRole('heading', { level: 1, name: 'Editar alimento' })).toBeNull();
    await screen.findByLabelText('Nome');
    await settle();

    type('Calorias (kcal)', '360');
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`/refeicao/${MEAL_ID}/alimento/${OWN_ID}`),
    );
    expect(new URLSearchParams(router.state.location.search).get('d')).toBe(DATE);
    expect(calls.patches).toHaveLength(1);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(localStorage.getItem(STORAGE_KEY)).not.toBeNull();
  });

  it('no fluxo, excluir volta para a busca sem perguntar sobre o lote', async () => {
    seedBatch();
    const calls = serve();
    const { router } = renderWithSession(
      `/refeicao/${MEAL_ID}/editar-alimento/${OWN_ID}?d=${DATE}`,
    );
    await screen.findByLabelText('Nome');
    await settle();

    fireEvent.click(screen.getByRole('button', { name: 'Excluir alimento' }));
    const confirm = await screen.findByRole('alertdialog', { name: 'Excluir este alimento?' });
    fireEvent.click(within(confirm).getByRole('button', { name: 'Excluir' }));
    await waitFor(() => expect(calls.deletes).toEqual([OWN_ID]));
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`/refeicao/${MEAL_ID}/buscar`),
    );
    expect(new URLSearchParams(router.state.location.search).get('d')).toBe(DATE);
    expect(screen.queryByRole('alertdialog', { name: 'Descartar o lote?' })).toBeNull();
    expect(localStorage.getItem(STORAGE_KEY)).not.toBeNull();
  });
});
