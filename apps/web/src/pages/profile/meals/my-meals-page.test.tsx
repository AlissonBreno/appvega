import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { CreateMealBody, Meal, PatchMealBody } from '@vega/domain';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { goals } from '~/test/profile';
import { renderWithSession } from '~/test/render-with-session';
import { server } from '~/test/server';

const id = (n: number) => `0193f0a0-0000-7000-8000-0000000005${String(n).padStart(2, '0')}`;

const CAFE: Meal = { id: id(1), name: 'Café da manhã', emoji: '☕', position: 0, archived: false };
const ALMOCO: Meal = { id: id(2), name: 'Almoço', emoji: '🍽️', position: 1, archived: false };
const LANCHE: Meal = { id: id(3), name: 'Café da tarde', emoji: '🥪', position: 2, archived: false };
const JANTAR: Meal = { id: id(4), name: 'Jantar', emoji: '🌙', position: 3, archived: false };
const CEIA: Meal = { id: id(5), name: 'Ceia', emoji: '🍵', position: 4, archived: true };

type Calls = {
  orders: string[][];
  creates: CreateMealBody[];
  patches: { id: string; body: PatchMealBody }[];
  archives: string[];
  restores: string[];
};

type ServeOptions = {
  active?: Meal[];
  archived?: Meal[];
  create?: (body: CreateMealBody) => Response;
  order?: () => Response | Promise<Response>;
  archive?: (id: string) => Response;
};

const apiError = (status: number, code: string, message: string, fields?: Record<string, string>) =>
  HttpResponse.json({ error: { code, message, ...(fields ? { fields } : {}) } }, { status });

/** API de refeições em memória: as escritas mudam as listas, como no servidor. */
function serveMeals(options: ServeOptions = {}): Calls {
  let active = [...(options.active ?? [CAFE, ALMOCO, LANCHE, JANTAR])];
  let archived = [...(options.archived ?? [CEIA])];
  const calls: Calls = { orders: [], creates: [], patches: [], archives: [], restores: [] };
  const positioned = () => active.map((m, position) => ({ ...m, position }));
  server.use(
    http.get('*/api/v1/meals', ({ request }) =>
      HttpResponse.json(
        new URL(request.url).searchParams.get('archived') === 'true' ? archived : positioned(),
      ),
    ),
    http.get('*/api/v1/me/goals', () => HttpResponse.json(goals)),
    http.put('*/api/v1/meals/order', async ({ request }) => {
      const { ids } = (await request.json()) as { ids: string[] };
      calls.orders.push(ids);
      if (options.order) return options.order();
      active = ids.map((mealId) => active.find((m) => m.id === mealId)!);
      return HttpResponse.json(positioned());
    }),
    http.post('*/api/v1/meals', async ({ request }) => {
      const body = (await request.json()) as CreateMealBody;
      calls.creates.push(body);
      if (options.create) return options.create(body);
      const meal: Meal = { id: id(50 + calls.creates.length), ...body, position: active.length, archived: false };
      active.push(meal);
      return HttpResponse.json(meal, { status: 201 });
    }),
    http.patch('*/api/v1/meals/:id', async ({ request, params }) => {
      const body = (await request.json()) as PatchMealBody;
      calls.patches.push({ id: String(params.id), body });
      active = active.map((m) => (m.id === params.id ? { ...m, ...body } : m));
      return HttpResponse.json(active.find((m) => m.id === params.id));
    }),
    http.post('*/api/v1/meals/:id/archive', ({ params }) => {
      const mealId = String(params.id);
      calls.archives.push(mealId);
      if (options.archive) return options.archive(mealId);
      const meal = { ...active.find((m) => m.id === mealId)!, archived: true };
      active = active.filter((m) => m.id !== mealId);
      archived = [...archived, meal];
      return HttpResponse.json(meal);
    }),
    http.post('*/api/v1/meals/:id/restore', ({ params }) => {
      const mealId = String(params.id);
      calls.restores.push(mealId);
      const meal = { ...archived.find((m) => m.id === mealId)!, archived: false };
      archived = archived.filter((m) => m.id !== mealId);
      active = [...active, meal];
      return HttpResponse.json(meal);
    }),
  );
  return calls;
}

const activeList = async () =>
  within(await screen.findByRole('region', { name: 'Ativas' })).findByRole('list');
/** Nomes das refeições na ordem da lista (pelo botão "Editar <nome>" de cada item). */
const names = (list: HTMLElement) =>
  within(list)
    .getAllByRole('listitem')
    .map((item) => within(item).getByRole('button', { name: /^Editar / }).textContent?.replace(/^Editar /, ''));

describe('Minhas refeições', () => {
  it('"Subir" na segunda refeição envia PUT /meals/order com as duas posições trocadas', async () => {
    const calls = serveMeals();
    renderWithSession('/perfil/refeicoes');
    const list = await activeList();
    expect(await screen.findByRole('heading', { name: 'Minhas refeições' })).toBeTruthy();

    fireEvent.click(within(list).getByRole('button', { name: 'Subir Almoço' }));

    await waitFor(() => expect(calls.orders).toHaveLength(1));
    expect(calls.orders[0]).toEqual([ALMOCO.id, CAFE.id, LANCHE.id, JANTAR.id]);
    expect(names(list)).toEqual(['Almoço', 'Café da manhã', 'Café da tarde', 'Jantar']);
  });

  it('a primeira não sobe, a última não desce, e o foco segue o botão da refeição movida', async () => {
    const calls = serveMeals();
    renderWithSession('/perfil/refeicoes');
    const list = await activeList();

    expect((within(list).getByRole('button', { name: 'Subir Café da manhã' }) as HTMLButtonElement).disabled).toBe(true);
    expect((within(list).getByRole('button', { name: 'Descer Jantar' }) as HTMLButtonElement).disabled).toBe(true);

    const up = within(list).getByRole('button', { name: 'Subir Café da tarde' });
    up.focus();
    fireEvent.click(up);

    await waitFor(() => expect(names(list)[1]).toBe('Café da tarde'));
    await waitFor(() =>
      expect(document.activeElement).toBe(within(list).getByRole('button', { name: 'Subir Café da tarde' })),
    );
    await waitFor(() => expect(calls.orders).toHaveLength(1));
    await waitFor(() => expect(list.getAttribute('aria-busy')).toBeNull());

    // Subiu para o topo: "Subir" fica desabilitado e o foco vai para o "Descer" da mesma refeição.
    const top = within(list).getByRole('button', { name: 'Subir Café da tarde' });
    top.focus();
    fireEvent.click(top);

    await waitFor(() => expect(names(list)[0]).toBe('Café da tarde'));
    await waitFor(() =>
      expect(document.activeElement).toBe(within(list).getByRole('button', { name: 'Descer Café da tarde' })),
    );
    await waitFor(() => expect(calls.orders).toHaveLength(2));
    expect(calls.orders[1]).toEqual([LANCHE.id, CAFE.id, ALMOCO.id, JANTAR.id]);
  });

  it('se a nova ordem falha, volta à ordem anterior e avisa', async () => {
    serveMeals({ order: () => HttpResponse.error() });
    renderWithSession('/perfil/refeicoes');
    const list = await activeList();

    fireEvent.click(within(list).getByRole('button', { name: 'Descer Café da manhã' }));

    expect(await screen.findByText('Sem conexão. Tente de novo.')).toBeTruthy();
    expect(names(list)).toEqual(['Café da manhã', 'Almoço', 'Café da tarde', 'Jantar']);
  });

  it('uma resposta 409 ao criar mostra "Já existe uma refeição com esse nome"', async () => {
    const calls = serveMeals({
      create: () =>
        apiError(409, 'CONFLICT', 'Já existe uma refeição ativa com esse nome', { name: 'Nome já usado' }),
    });
    renderWithSession('/perfil/refeicoes');
    await activeList();

    fireEvent.click(screen.getByRole('button', { name: 'Adicionar refeição' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nova refeição' });
    fireEvent.change(within(dialog).getByLabelText('Nome'), { target: { value: 'almoço' } });
    fireEvent.change(within(dialog).getByLabelText('Emoji'), { target: { value: '🥗' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(calls.creates).toEqual([{ name: 'almoço', emoji: '🥗' }]));
    const input = within(dialog).getByLabelText('Nome');
    await waitFor(() => expect(input.getAttribute('aria-invalid')).toBe('true'));
    const errorId = input.getAttribute('aria-describedby') ?? '';
    expect(document.getElementById(errorId)?.textContent).toBe('Já existe uma refeição com esse nome');
  });

  it('criar com sucesso fecha o diálogo e mostra a nova refeição no fim da lista', async () => {
    const calls = serveMeals();
    renderWithSession('/perfil/refeicoes');
    const list = await activeList();

    fireEvent.click(screen.getByRole('button', { name: 'Adicionar refeição' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nova refeição' });
    fireEvent.change(within(dialog).getByLabelText('Nome'), { target: { value: '  Pré-treino ' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Salvar' }));

    // Emoji em branco: usa o padrão.
    await waitFor(() => expect(calls.creates).toEqual([{ name: 'Pré-treino', emoji: '🍽️' }]));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(names(list).at(-1)).toBe('Pré-treino'));
  });

  it('um 400 com fields mostra cada erro no seu campo', async () => {
    serveMeals({
      create: () =>
        apiError(400, 'VALIDATION', 'Dados inválidos', { emoji: 'Emoji inválido', name: 'Nome inválido' }),
    });
    renderWithSession('/perfil/refeicoes');
    await activeList();

    fireEvent.click(screen.getByRole('button', { name: 'Adicionar refeição' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nova refeição' });
    fireEvent.change(within(dialog).getByLabelText('Nome'), { target: { value: 'Ceia' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Salvar' }));

    const emoji = within(dialog).getByLabelText('Emoji');
    await waitFor(() => expect(emoji.getAttribute('aria-invalid')).toBe('true'));
    const describedBy = (emoji.getAttribute('aria-describedby') ?? '').split(' ');
    expect(describedBy.map((ref) => document.getElementById(ref)?.textContent)).toContain('Emoji inválido');
    expect(within(dialog).getByLabelText('Nome').getAttribute('aria-invalid')).toBe('true');
  });

  it('editar abre o diálogo com o nome e o emoji da refeição e envia o PATCH', async () => {
    const calls = serveMeals();
    renderWithSession('/perfil/refeicoes');
    const list = await activeList();

    fireEvent.click(within(list).getByRole('button', { name: 'Editar Jantar' }));
    const dialog = await screen.findByRole('dialog', { name: 'Editar refeição' });
    const name = within(dialog).getByLabelText('Nome') as HTMLInputElement;
    expect(name.value).toBe('Jantar');
    expect((within(dialog).getByLabelText('Emoji') as HTMLInputElement).value).toBe('🌙');
    fireEvent.change(name, { target: { value: 'Janta' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(calls.patches).toEqual([{ id: JANTAR.id, body: { name: 'Janta', emoji: '🌙' } }]));
    await waitFor(() => expect(names(list).at(-1)).toBe('Janta'));
  });

  it('com uma única refeição ativa, "Arquivar" fica desabilitado e diz o motivo', async () => {
    serveMeals({ active: [ALMOCO], archived: [] });
    renderWithSession('/perfil/refeicoes');
    const list = await activeList();

    const archive = within(list).getByRole('button', { name: 'Arquivar Almoço' }) as HTMLButtonElement;
    expect(archive.disabled).toBe(true);
    const reasonId = archive.getAttribute('aria-describedby') ?? '';
    expect(document.getElementById(reasonId)?.textContent).toBe(
      'Pelo menos uma refeição precisa ficar ativa.',
    );
    expect(screen.getByText('Pelo menos uma refeição precisa ficar ativa.')).toBeTruthy();
  });

  it('arquivar pede confirmação na tela e só então envia POST /meals/:id/archive', async () => {
    const calls = serveMeals();
    renderWithSession('/perfil/refeicoes');
    const list = await activeList();

    fireEvent.click(within(list).getByRole('button', { name: 'Arquivar Jantar' }));
    const confirm = await screen.findByRole('alertdialog', { name: 'Arquivar Jantar?' });
    expect(document.activeElement).toBe(within(confirm).getByRole('button', { name: 'Cancelar' }));
    expect(calls.archives).toHaveLength(0);

    fireEvent.click(within(confirm).getByRole('button', { name: 'Arquivar' }));

    await waitFor(() => expect(calls.archives).toEqual([JANTAR.id]));
    const archivedSection = screen.getByRole('region', { name: 'Arquivadas' });
    expect(await within(archivedSection).findByText('Jantar')).toBeTruthy();
    await waitFor(() => expect(names(list)).not.toContain('Jantar'));
    // O item focado sumiu: o foco vai para o título "Ativas", não para o <body>.
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('heading', { level: 2, name: 'Ativas' })),
    );
  });

  it('"Reativar" envia POST /meals/:id/restore', async () => {
    const calls = serveMeals();
    renderWithSession('/perfil/refeicoes');
    const archivedSection = await screen.findByRole('region', { name: 'Arquivadas' });

    const restore = await within(archivedSection).findByRole('button', { name: 'Reativar Ceia' });
    restore.focus();
    fireEvent.click(restore);

    await waitFor(() => expect(calls.restores).toEqual([CEIA.id]));
    const list = await activeList();
    await waitFor(() => expect(names(list).at(-1)).toBe('Ceia'));
    // O item focado saiu das arquivadas: o foco segue a refeição até a lista das ativas.
    await waitFor(() =>
      expect(document.activeElement).toBe(within(list).getByRole('button', { name: 'Editar Ceia' })),
    );
  });

  it('reativar com o nome já usado por uma ativa (409) explica o conflito', async () => {
    serveMeals();
    server.use(
      http.post('*/api/v1/meals/:id/restore', () =>
        apiError(409, 'CONFLICT', 'Já existe uma refeição ativa com esse nome', { name: 'Nome já usado' }),
      ),
    );
    renderWithSession('/perfil/refeicoes');
    const archivedSection = await screen.findByRole('region', { name: 'Arquivadas' });

    fireEvent.click(await within(archivedSection).findByRole('button', { name: 'Reativar Ceia' }));

    expect(
      await within(archivedSection).findByText(
        'Já existe uma refeição ativa com esse nome. Renomeie a outra antes de reativar.',
      ),
    ).toBeTruthy();
  });
});
