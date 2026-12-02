import { onlineManager } from '@tanstack/react-query';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { todayLocal, type Day } from '@vega/domain';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatKcal, formatKcalNumber } from '~/lib/format';
import { queryKeys } from '~/query/keys';
import { createQueryClient } from '~/query/query-client';
import { DATE, day, ENTRY_A, MEAL_ID, me } from '~/test/fixtures';
import { deferred } from '~/test/query';
import { renderWithSession } from '~/test/render-with-session';
import { server } from '~/test/server';

const ARCHIVED_ID = '0193f0a0-0000-7000-8000-000000000002';
const ENTRY_C = '0193f0a0-0000-7000-8000-000000000203';

const withArchived: Day = {
  ...day,
  totals: { kcal: 1108, carbG: 120, proteinG: 60, fatG: 30 },
  meals: [
    ...day.meals,
    {
      id: ARCHIVED_ID,
      name: 'Ceia antiga',
      emoji: '🌙',
      position: 2,
      archived: true,
      entries: [{ ...day.meals[0]!.entries[0]!, id: ENTRY_C, mealId: ARCHIVED_ID, foodName: 'Leite' }],
    },
  ],
};

const emptyDay = (date: string): Day => ({
  ...day,
  date,
  totals: { kcal: 0, carbG: 0, proteinG: 0, fatG: 0 },
  meals: day.meals.map((meal) => ({ ...meal, entries: [] })),
});

/** Dias vizinhos (pré-carregados) respondem vazios; o dia do teste responde `body`. */
function serveDays(body: Day = withArchived) {
  const requested: string[] = [];
  server.use(
    http.get('*/api/v1/days/:date', ({ params }) => {
      requested.push(String(params.date));
      return HttpResponse.json(params.date === body.date ? body : emptyDay(String(params.date)));
    }),
  );
  return requested;
}

const setOnline = (value: boolean) =>
  vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(value);

const expandMeal = (name: string) => {
  fireEvent.click(screen.getByRole('button', { name: `Expandir ${name}` }));
};

afterEach(() => {
  vi.restoreAllMocks();
  // O evento 'offline' de um teste muda o estado global do TanStack Query.
  onlineManager.setOnline(true);
});

describe('Home', () => {
  it('mostra o anel em kcal, colunas de macros, título Registro de Refeições e refeições em acordeão', async () => {
    serveDays();
    renderWithSession(`/?d=${DATE}`);

    expect(await screen.findByText(formatKcalNumber(1108))).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'Meta diária' })).toBeTruthy();
    expect(screen.getByText(formatKcal(2000))).toBeTruthy();
    expect(screen.getByText('120 g')).toBeTruthy();
    expect(screen.getByText('Carb / 250 g')).toBeTruthy();
    expect(screen.getByText('60 g')).toBeTruthy();
    expect(screen.getByText('Prot / 120 g')).toBeTruthy();
    expect(screen.getByText('30 g')).toBeTruthy();
    expect(screen.getByText('Gord / 60 g')).toBeTruthy();

    const h1 = screen.getAllByRole('heading', { level: 1 });
    expect(h1).toHaveLength(1);
    expect(h1[0]?.textContent).toBe('VEGA');
    expect(screen.getByText('Segunda-feira, 30 de novembro')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'Registro de Refeições' })).toBeTruthy();

    // Começam recolhidas.
    expect(screen.getByRole('heading', { level: 3, name: /Almoço/ })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 3, name: /Ceia antiga/ })).toBeTruthy();
    expect(screen.queryByText('Arroz branco cozido')).toBeNull();
    expect(screen.queryByText('Leite')).toBeNull();

    // Link "+" funciona mesmo recolhida.
    expect(screen.getByRole('link', { name: 'Adicionar alimento ao Almoço' }).getAttribute('href')).toBe(
      `/refeicao/${MEAL_ID}/buscar?d=${DATE}`,
    );

    // Abrir Almoço revela linhas C/P/G e subtotal.
    expandMeal('Almoço');
    const lunchCard = screen.getByRole('heading', { level: 3, name: /Almoço/ }).closest('section')!;
    expect(within(lunchCard).getAllByText('Arroz branco cozido')).toHaveLength(2);
    expect(within(lunchCard).getByText('42,2 g')).toBeTruthy();
    expect(within(lunchCard).getByText('3,8 g')).toBeTruthy();
    expect(within(lunchCard).getByText('0,3 g')).toBeTruthy();
    expect(within(lunchCard).getByText('Subtotal')).toBeTruthy();
    expect(within(lunchCard).getByText('98,4 g')).toBeTruthy();
    expect(screen.getAllByRole('link', { name: /Editar Arroz branco cozido/ })).toHaveLength(2);
    expect(screen.getAllByRole('link', { name: /Editar Arroz branco cozido/ })[0]?.getAttribute('href')).toBe(
      `/registro/${ENTRY_A}?d=${DATE}`,
    );

    // Abrir Ceia antiga fecha Almoço.
    expandMeal('Ceia antiga');
    expect(screen.queryByText('Arroz branco cozido')).toBeNull();
    expect(screen.getByText('Leite')).toBeTruthy();
  });

  it('refeição vazia aberta não mostra "Nada registrado ainda"', async () => {
    serveDays(emptyDay(DATE));
    renderWithSession(`/?d=${DATE}`);
    await screen.findByRole('heading', { level: 3, name: /Almoço/ });

    expandMeal('Almoço');
    expect(screen.queryByText('Nada registrado ainda.')).toBeNull();
    expect(screen.queryByText('Subtotal')).toBeNull();
  });

  it('todo link da Home tem o texto visível dentro do nome acessível (WCAG 2.5.3)', async () => {
    serveDays();
    renderWithSession(`/?d=${DATE}`);
    await screen.findByRole('heading', { level: 3, name: /Almoço/ });
    expandMeal('Almoço');
    await screen.findAllByRole('link', { name: /Editar Arroz branco cozido/ });

    // Texto que aparece na tela, sem o que é só para leitor de tela. Compara só letras e números
    // (sem emoji, pontuação nem espaços, que o nome acessível põe entre os blocos).
    const squash = (text: string) => text.replace(/[^\p{L}\p{N}]+/gu, '').toLowerCase();
    const visibleText = (element: HTMLElement) => {
      const clone = element.cloneNode(true) as HTMLElement;
      for (const hidden of clone.querySelectorAll('.sr-only')) hidden.remove();
      return squash(clone.textContent ?? '');
    };
    const names = new Map<HTMLElement, string>();
    screen.getAllByRole('link', {
      name: (name, element) => {
        names.set(element as HTMLElement, squash(name));
        return true;
      },
    });
    const mismatches = [...names]
      .filter(([element, name]) => !name.includes(visibleText(element)))
      .map(([element, name]) => `"${visibleText(element)}" fora de "${name}"`);
    expect(mismatches).toEqual([]);
  });

  it('o seletor mostra 7 dias centrados no dia escolhido, sem setas nem "hoje", e navega com ?d=', async () => {
    serveDays();
    const { router } = renderWithSession(`/?d=${DATE}`);
    const nav = await screen.findByRole('navigation', { name: 'Semana' });
    const links = within(nav).getAllByRole('link');
    expect(links).toHaveLength(7);
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/?d=2026-11-27',
      '/?d=2026-11-28',
      '/?d=2026-11-29',
      '/?d=2026-11-30',
      '/?d=2026-12-01',
      '/?d=2026-12-02',
      '/?d=2026-12-03',
    ]);
    expect(within(nav).queryByText(/hoje/i)).toBeNull();
    expect(within(nav).queryByRole('link', { name: /Semana anterior/ })).toBeNull();
    expect(within(nav).queryByRole('link', { name: /Próxima semana/ })).toBeNull();

    const current = screen.getByRole('link', { current: 'date' });
    expect(current.textContent).toContain('30');
    fireEvent.click(screen.getByRole('link', { name: /Terça-feira, 1 de dezembro/ }));
    await waitFor(() => expect(router.state.location.search).toBe('?d=2026-12-01'));
  });

  it('o visto no seletor aparece só no dia de hoje quando o kcal atinge a meta', async () => {
    const today = todayLocal();
    const metToday: Day = {
      ...day,
      date: today,
      totals: { kcal: 2100, carbG: 250, proteinG: 120, fatG: 60 },
    };
    serveDays(metToday);
    renderWithSession('/');

    const nav = await screen.findByRole('navigation', { name: 'Semana' });
    await waitFor(() => expect(within(nav).getByText('✓')).toBeTruthy());
    expect(within(nav).queryByText(/hoje/i)).toBeNull();
  });

  it('o visto não aparece quando hoje ainda está abaixo da meta', async () => {
    const today = todayLocal();
    const belowToday: Day = {
      ...day,
      date: today,
      totals: { kcal: 1108, carbG: 120, proteinG: 60, fatG: 30 },
    };
    serveDays(belowToday);
    renderWithSession('/');

    await screen.findByText(formatKcalNumber(1108));
    const nav = screen.getByRole('navigation', { name: 'Semana' });
    expect(within(nav).queryByText('✓')).toBeNull();
  });

  it('?d=2026-11-29 busca GET /days/2026-11-29 e pré-carrega os vizinhos', async () => {
    const requested = serveDays(emptyDay('2026-11-29'));
    renderWithSession('/?d=2026-11-29');
    await waitFor(() => expect(requested).toContain('2026-11-29'));
    await waitFor(() => {
      expect(requested).toContain('2026-11-28');
      expect(requested).toContain('2026-11-30');
    });
  });

  it('?d inválido cai para hoje', async () => {
    const requested = serveDays();
    renderWithSession('/?d=banana');
    await waitFor(() => expect(requested.length).toBeGreaterThan(0));
    expect(requested).not.toContain('banana');
    expect(requested).toContain(todayLocal());
  });

  it('remover pede confirmação fora do card; confirmar faz o DELETE e o item some na hora', async () => {
    serveDays();
    const gate = deferred();
    const deleted: string[] = [];
    server.use(
      http.delete('*/api/v1/entries/:id', async ({ params }) => {
        deleted.push(String(params.id));
        await gate.promise;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderWithSession(`/?d=${DATE}`);
    await screen.findByText(formatKcalNumber(1108));
    expandMeal('Almoço');

    const card = screen.getByRole('heading', { level: 3, name: /Almoço/ }).closest('section')!;
    const grip = screen.getAllByRole('button', { name: 'Ações de Arroz branco cozido' })[0]!;
    fireEvent.click(grip);
    expect(grip.getAttribute('aria-expanded')).toBe('true');

    fireEvent.click(screen.getAllByRole('button', { name: /^Excluir Arroz branco cozido/ })[0]!);
    const dialog = screen.getByRole('dialog');
    expect(card.contains(dialog)).toBe(false);
    expect(within(dialog).getByText('Remover este alimento?')).toBeTruthy();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Remover' }));
    await waitFor(() => expect(within(card).queryByText('150 g')).toBeNull());
    expect(deleted).toEqual([ENTRY_A]);
    expect(within(card).getByText('200 g')).toBeTruthy();
    await act(async () => gate.resolve());
  });

  it('cancelar a confirmação mantém o item', async () => {
    serveDays();
    renderWithSession(`/?d=${DATE}`);
    await screen.findByText(formatKcalNumber(1108));
    expandMeal('Almoço');
    fireEvent.click(screen.getAllByRole('button', { name: /^Excluir Arroz/ })[0]!);
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByText('Remover este alimento?')).toBeNull());
    expect(
      within(screen.getByRole('heading', { level: 3, name: /Almoço/ }).closest('section')!).getByText(
        '150 g',
      ),
    ).toBeTruthy();
  });

  it('registro provisório do lote aparece, sem editar nem remover', async () => {
    const provisional: Day = {
      ...withArchived,
      meals: [
        {
          ...withArchived.meals[0]!,
          entries: [{ ...withArchived.meals[0]!.entries[0]!, id: 'lote-1:0', foodName: 'Feijão' }],
        },
      ],
    };
    serveDays(provisional);
    renderWithSession(`/?d=${DATE}`);
    await screen.findByRole('heading', { level: 3, name: /Almoço/ });
    expandMeal('Almoço');

    expect(screen.getByText('Feijão')).toBeTruthy();
    expect(screen.queryByRole('link', { name: /Editar Feijão/ })).toBeNull();
    const remove = screen.getByRole('button', { name: /^Excluir Feijão/ });
    expect((remove as HTMLButtonElement).disabled).toBe(true);
  });

  it('offline, os botões "+" e de remover ficam desabilitados', async () => {
    serveDays();
    renderWithSession(`/?d=${DATE}`);
    await screen.findByText(formatKcalNumber(1108));
    expandMeal('Almoço');

    act(() => {
      setOnline(false);
      window.dispatchEvent(new Event('offline'));
    });

    const add = await screen.findByRole('button', {
      name: 'Adicionar alimento ao Almoço (indisponível offline)',
    });
    expect((add as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByRole('link', { name: /Adicionar alimento/ })).toBeNull();
    for (const button of screen.getAllByRole('button', { name: /^Excluir / })) {
      expect((button as HTMLButtonElement).disabled).toBe(true);
    }
  });

  it('abertura sem internet: mostra os registros do cache e o OfflineBanner', async () => {
    setOnline(false);
    const client = createQueryClient();
    client.setQueryData(queryKeys.me(), me);
    client.setQueryData(queryKeys.day(DATE), withArchived);
    renderWithSession(`/?d=${DATE}`, { client });
    server.use(
      http.post('*/api/v1/auth/refresh', () => HttpResponse.error()),
      http.get('*/api/v1/days/:date', () => HttpResponse.error()),
    );

    expect(await screen.findByText(formatKcalNumber(1108))).toBeTruthy();
    expandMeal('Almoço');
    expect(screen.getAllByText('Arroz branco cozido').length).toBeGreaterThan(0);
    expect(screen.getByText(/Você está offline/)).toBeTruthy();
    client.clear();
  });

  it('a confirmação recebe o foco ao abrir; ao confirmar, o foco vai para o título da refeição', async () => {
    serveDays();
    server.use(http.delete('*/api/v1/entries/:id', () => new HttpResponse(null, { status: 204 })));
    renderWithSession(`/?d=${DATE}`);
    await screen.findByText(formatKcalNumber(1108));
    expandMeal('Almoço');

    fireEvent.click(screen.getAllByRole('button', { name: /^Excluir Arroz/ })[0]!);
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Cancelar' })),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Remover' }));
    const headingButton = within(
      screen.getByRole('heading', { level: 3, name: /Almoço/ }),
    ).getByRole('button');
    await waitFor(() => expect(document.activeElement).toBe(headingButton));
  });

  it('no celular, cada item abre e fecha sua gaveta de ações de forma independente', async () => {
    serveDays();
    renderWithSession(`/?d=${DATE}`);
    await screen.findByText(formatKcalNumber(1108));
    expandMeal('Almoço');

    const grips = screen.getAllByRole('button', { name: 'Ações de Arroz branco cozido' });
    const firstRow = grips[0]!.closest('li')!;
    const secondRow = grips[1]!.closest('li')!;

    expect(grips[0]!.getAttribute('aria-expanded')).toBe('false');
    expect(grips[1]!.getAttribute('aria-expanded')).toBe('false');

    // Swipe para a esquerda abre a primeira gaveta.
    fireEvent.touchStart(firstRow, { touches: [{ clientX: 240, clientY: 100 }] });
    fireEvent.touchEnd(firstRow, { changedTouches: [{ clientX: 120, clientY: 102 }] });
    expect(grips[0]!.getAttribute('aria-expanded')).toBe('true');
    expect(firstRow.scrollLeft).toBe(104);

    // Abrir a segunda via scroll nativo mantém a primeira aberta, sem interferir nela.
    secondRow.scrollLeft = 104;
    fireEvent.scroll(secondRow);
    expect(grips[1]!.getAttribute('aria-expanded')).toBe('true');
    expect(grips[0]!.getAttribute('aria-expanded')).toBe('true');
    expect(firstRow.scrollLeft).toBe(104);

    // Swipe para a direita fecha apenas a segunda gaveta.
    fireEvent.touchStart(secondRow, { touches: [{ clientX: 120, clientY: 100 }] });
    fireEvent.touchEnd(secondRow, { changedTouches: [{ clientX: 240, clientY: 102 }] });
    expect(grips[1]!.getAttribute('aria-expanded')).toBe('false');
    expect(secondRow.scrollLeft).toBe(0);
    expect(grips[0]!.getAttribute('aria-expanded')).toBe('true');
    expect(firstRow.scrollLeft).toBe(104);
  });

  it('no desktop, o padding vertical fica no <li> para evitar salto de altura ao mostrar as ações', async () => {
    serveDays();
    renderWithSession(`/?d=${DATE}`);
    await screen.findByText(formatKcalNumber(1108));
    expandMeal('Almoço');

    const grip = screen.getAllByRole('button', { name: 'Ações de Arroz branco cozido' })[0]!;
    const row = grip.closest('li')!;
    const content = row.children[0] as HTMLElement;
    const actions = row.children[1] as HTMLElement;

    expect(row.className).toContain('py-3');
    expect(content.className).not.toContain('py-3');
    expect(actions.className).not.toContain('lg:py-0');
  });
});
