import { onlineManager } from '@tanstack/react-query';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { todayLocal, type Day, type DayMark } from '@vega/domain';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { monthMarksRange } from '~/api/diary';
import { formatKcal, formatKcalNumber } from '~/lib/format';
import { queryKeys } from '~/query/keys';
import { createQueryClient } from '~/query/query-client';
import { DATE, day, ENTRY_A, MEAL_ID, me } from '~/test/fixtures';
import { deferred } from '~/test/query';
import { renderWithSession } from '~/test/render-with-session';
import { setViewportWidth } from '~/test/setup';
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
function serveDays(body: Day = withArchived, marks: DayMark[] = []) {
  const requested: string[] = [];
  server.use(
    http.get('*/api/v1/days/marks', () => HttpResponse.json(marks)),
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

  it('mostra ícone verde (≥ 90%) e amarelo (em progresso) na faixa, com rótulo acessível e ícone aria-hidden', async () => {
    const marks: DayMark[] = [
      { date: '2026-11-28', kcal: 1800, goalKcal: 2000 }, // 90% -> no caminho (verde)
      { date: '2026-11-29', kcal: 500, goalKcal: 2000 }, // < 90% -> em progresso (amarelo)
      { date: '2026-12-01', kcal: 2300, goalKcal: 2000 }, // > 100% -> no caminho (sem teto)
      { date: '2026-12-02', kcal: 2000, goalKcal: 0 }, // meta zero -> em progresso (nunca verde)
    ];
    serveDays(
      {
        ...day,
        date: DATE,
        totals: { kcal: 1900, carbG: 200, proteinG: 100, fatG: 50 },
      },
      marks,
    );
    renderWithSession(`/?d=${DATE}`);

    const nav = await screen.findByRole('navigation', { name: 'Semana' });
    await waitFor(() =>
      expect(within(nav).getByRole('link', { name: /28 de novembro, perto da meta/ })).toBeTruthy(),
    );

    const onTrack28 = within(nav).getByRole('link', { name: /28 de novembro, perto da meta/ });
    const mark28 = onTrack28.querySelector('[data-day-progress="on_track"]');
    expect(mark28?.getAttribute('aria-hidden')).toBe('true');
    expect(mark28?.querySelector('svg')?.getAttribute('class')).toContain('text-primary-text');

    const inProgress29 = within(nav).getByRole('link', { name: /29 de novembro, em progresso/ });
    const mark29 = inProgress29.querySelector('[data-day-progress="in_progress"]');
    expect(mark29?.getAttribute('aria-hidden')).toBe('true');
    expect(mark29?.querySelector('span')?.className).toContain('bg-fat');

    // Dia aberto (30/11) sai do Day em cache (1900 / 2000 -> verde), mesmo sem vir em /days/marks.
    const open30 = within(nav).getByRole('link', { name: /30 de novembro, perto da meta/ });
    expect(open30.querySelector('[data-day-progress="on_track"]')).toBeTruthy();

    // Acima de 100% continua verde; meta zero fica amarelo; dia sem alimentos (27/11) não tem ícone.
    expect(within(nav).getByRole('link', { name: /1 de dezembro, perto da meta/ })).toBeTruthy();
    expect(within(nav).getByRole('link', { name: /2 de dezembro, em progresso/ })).toBeTruthy();

    const empty27 = within(nav).getByRole('link', { name: /27 de novembro/ });
    expect(empty27.textContent).not.toMatch(/perto da meta|em progresso/);
    expect(empty27.querySelector('[data-day-progress]')).toBeNull();
    expect(within(nav).queryByText('✓')).toBeNull();
  });

  it('o ícone do dia aberto atualiza na hora ao apagar o último alimento, antes do resumo voltar', async () => {
    const singleEntryDay: Day = {
      ...day,
      date: DATE,
      totals: { kcal: 192, carbG: 42.2, proteinG: 3.8, fatG: 0.3 },
      meals: [{ ...day.meals[0]!, entries: [day.meals[0]!.entries[0]!] }],
    };
    const deleteGate = deferred();
    server.use(
      http.get('*/api/v1/days/marks', () =>
        HttpResponse.json([{ date: DATE, kcal: 192, goalKcal: 2000 }] satisfies DayMark[]),
      ),
      http.get('*/api/v1/days/:date', ({ params }) =>
        HttpResponse.json(params.date === DATE ? singleEntryDay : emptyDay(String(params.date))),
      ),
      http.delete('*/api/v1/entries/:id', async () => {
        await deleteGate.promise;
        return new HttpResponse(null, { status: 204 });
      }),
    );

    renderWithSession(`/?d=${DATE}`);
    await screen.findByRole('heading', { level: 3, name: /Almoço/ });
    const nav = screen.getByRole('navigation', { name: 'Semana' });
    expect(within(nav).getByRole('link', { name: /30 de novembro, em progresso/ })).toBeTruthy();

    expandMeal('Almoço');
    fireEvent.click(screen.getByRole('button', { name: /^Excluir Arroz branco cozido/ }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Remover' }));

    // Ainda antes do DELETE responder, o ícone some do dia aberto.
    await waitFor(() => {
      const openLink = within(nav).getByRole('link', { current: 'date' });
      expect(openLink.querySelector('[data-day-progress]')).toBeNull();
    });
    await act(async () => deleteGate.resolve());
  });

  it('trocar de dia dentro do mês não dispara nova busca em /days/marks; trocar de mês pede uma vez', async () => {
    const marksRequests: Array<{ from: string | null; to: string | null }> = [];
    server.use(
      http.get('*/api/v1/days/marks', ({ request }) => {
        const params = new URL(request.url).searchParams;
        marksRequests.push({ from: params.get('from'), to: params.get('to') });
        return HttpResponse.json([]);
      }),
      http.get('*/api/v1/days/:date', ({ params }) =>
        HttpResponse.json(emptyDay(String(params.date))),
      ),
    );

    const { router } = renderWithSession('/?d=2026-11-30');
    await screen.findByRole('navigation', { name: 'Semana' });
    await waitFor(() => expect(marksRequests).toHaveLength(1));
    expect(marksRequests[0]).toEqual(monthMarksRange('2026-11-30'));

    // Outro dia no mesmo mês (29/11): mantém a chave da query, sem rede.
    fireEvent.click(screen.getByRole('link', { name: /29 de novembro/ }));
    await waitFor(() => expect(router.state.location.search).toBe('?d=2026-11-29'));
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(marksRequests).toHaveLength(1);

    // Dia em outro mês (01/12): pede o intervalo estável de dezembro uma vez.
    fireEvent.click(screen.getByRole('link', { name: /1 de dezembro/ }));
    await waitFor(() => expect(router.state.location.search).toBe('?d=2026-12-01'));
    await waitFor(() => expect(marksRequests).toHaveLength(2));
    expect(marksRequests[1]).toEqual(monthMarksRange('2026-12-01'));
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
    const { from, to } = monthMarksRange(DATE);
    client.setQueryData(queryKeys.me(), me);
    client.setQueryData(queryKeys.day(DATE), withArchived);
    client.setQueryData(queryKeys.dayMarks(from, to), [
      { date: '2026-11-29', kcal: 1900, goalKcal: 2000 },
    ]);
    renderWithSession(`/?d=${DATE}`, { client });
    server.use(
      http.post('*/api/v1/auth/refresh', () => HttpResponse.error()),
      http.get('*/api/v1/days/marks', () => HttpResponse.error()),
      http.get('*/api/v1/days/:date', () => HttpResponse.error()),
    );

    expect(await screen.findByText(formatKcalNumber(1108))).toBeTruthy();
    expect(screen.getByRole('link', { name: /29 de novembro, perto da meta/ })).toBeTruthy();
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

describe('Calendário mensal', () => {
  const TRIGGER = 'Segunda-feira, 30 de novembro, abrir calendário';

  /** Responde marcas por mês (chave `from`) e registra cada requisição a `/days/marks`. */
  const serveMarks = (byFrom: Record<string, DayMark[]>, body?: Day) => {
    const marksRequests: Array<{ from: string | null; to: string | null }> = [];
    server.use(
      http.get('*/api/v1/days/marks', ({ request }) => {
        const params = new URL(request.url).searchParams;
        const from = params.get('from');
        marksRequests.push({ from, to: params.get('to') });
        return HttpResponse.json(byFrom[from ?? ''] ?? []);
      }),
      http.get('*/api/v1/days/:date', ({ params }) =>
        HttpResponse.json(
          body && params.date === body.date ? body : emptyDay(String(params.date)),
        ),
      ),
    );
    return marksRequests;
  };

  const novemberMarks: DayMark[] = [
    { date: '2026-11-15', kcal: 1800, goalKcal: 2000 },
    { date: '2026-11-20', kcal: 500, goalKcal: 2000 },
  ];

  const openCalendar = async () => {
    fireEvent.click(await screen.findByRole('button', { name: TRIGGER }));
    return await screen.findByRole('dialog');
  };

  it('no celular abre um sheet inferior com as marcas em cache, sem nova requisição', async () => {
    const marksRequests = serveMarks(
      {
        [monthMarksRange('2026-11-30').from]: [
          ...novemberMarks,
          { date: '2026-11-28', kcal: 1800, goalKcal: 2000 },
        ],
      },
      {
        ...day,
        date: '2026-11-30',
        totals: { kcal: 1900, carbG: 200, proteinG: 100, fatG: 50 },
      },
    );
    renderWithSession('/?d=2026-11-30');
    await waitFor(() => expect(marksRequests).toHaveLength(1));
    await screen.findByText(formatKcalNumber(1900));
    // Marcas já chegaram (visíveis na faixa semanal) antes de abrir o calendário.
    await screen.findByRole('link', { name: /28 de novembro, perto da meta/ });

    const calendar = await openCalendar();
    expect(document.querySelector('[data-slot="sheet-content"][data-side="bottom"]')).toBeTruthy();
    expect(document.querySelector('[data-slot="dialog-content"]')).toBeNull();
    expect(within(calendar).getByText('Novembro de 2026')).toBeTruthy();
    expect(within(calendar).getByText('Perto da meta')).toBeTruthy();
    expect(within(calendar).getByText('Em progresso')).toBeTruthy();

    const selected = calendar.querySelector('[aria-current="date"]');
    expect(selected?.textContent).toContain('30');

    const day15 = within(calendar).getByRole('button', { name: /15 de novembro, perto da meta/ });
    const mark15 = day15.querySelector('[data-day-progress="on_track"]');
    expect(mark15?.getAttribute('aria-hidden')).toBe('true');
    const day20 = within(calendar).getByRole('button', { name: /20 de novembro, em progresso/ });
    const mark20 = day20.querySelector('[data-day-progress="in_progress"]');
    expect(mark20?.getAttribute('aria-hidden')).toBe('true');

    // Dia aberto vem do Day em cache, mesmo sem constar em /days/marks.
    expect(
      within(calendar).getByRole('button', { name: /30 de novembro, perto da meta/ }),
    ).toBeTruthy();

    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(marksRequests).toHaveLength(1);
  });

  it('no desktop abre um diálogo', async () => {
    setViewportWidth(1280);
    serveMarks({});
    renderWithSession('/?d=2026-11-30');
    const calendar = await openCalendar();

    expect(document.querySelector('[data-slot="dialog-content"]')).toBeTruthy();
    expect(document.querySelector('[data-slot="sheet-content"]')).toBeNull();
    expect(within(calendar).getByText('Novembro de 2026')).toBeTruthy();
  });

  it('navega entre meses e busca as marcas de cada mês uma vez', async () => {
    const marksRequests = serveMarks({
      [monthMarksRange('2026-12-01').from]: [{ date: '2026-12-10', kcal: 1900, goalKcal: 2000 }],
    });
    renderWithSession('/?d=2026-11-30');
    await waitFor(() => expect(marksRequests).toHaveLength(1));
    const calendar = await openCalendar();

    fireEvent.click(within(calendar).getByRole('button', { name: 'Próximo mês' }));
    expect(await within(calendar).findByText('Dezembro de 2026')).toBeTruthy();
    await waitFor(() => expect(marksRequests).toHaveLength(2));
    expect(marksRequests[1]).toEqual(monthMarksRange('2026-12-01'));
    expect(
      await within(calendar).findByRole('button', { name: /10 de dezembro, perto da meta/ }),
    ).toBeTruthy();

    fireEvent.click(within(calendar).getByRole('button', { name: 'Mês anterior' }));
    fireEvent.click(within(calendar).getByRole('button', { name: 'Mês anterior' }));
    expect(await within(calendar).findByText('Outubro de 2026')).toBeTruthy();
    await waitFor(() =>
      expect(marksRequests.at(-1)).toEqual(monthMarksRange('2026-10-01')),
    );
    // Passar por novembro de novo foi cache hit: só nov, dez e out foram buscados.
    expect(marksRequests).toHaveLength(3);
  });

  it('fechar com "Fechar" desmonta o calendário e reabrir volta ao mês do dia selecionado', async () => {
    serveMarks({});
    renderWithSession('/?d=2026-11-30');
    const calendar = await openCalendar();
    fireEvent.click(within(calendar).getByRole('button', { name: 'Próximo mês' }));
    expect(await within(calendar).findByText('Dezembro de 2026')).toBeTruthy();

    fireEvent.click(within(calendar).getByRole('button', { name: 'Fechar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.queryByText('Dezembro de 2026')).toBeNull();

    const reopened = await openCalendar();
    expect(within(reopened).getByText('Novembro de 2026')).toBeTruthy();
    expect(within(reopened).queryByText('Dezembro de 2026')).toBeNull();
  });

  it('selecionar um dia fecha o calendário e navega para ?d=', async () => {
    serveMarks({});
    const { router } = renderWithSession('/?d=2026-11-30');
    const calendar = await openCalendar();

    fireEvent.click(within(calendar).getByRole('button', { name: /15 de novembro/ }));
    await waitFor(() => expect(router.state.location.search).toBe('?d=2026-11-15'));
    await waitFor(() => expect(screen.queryByText('Novembro de 2026')).toBeNull());
  });

  it('o atalho "Hoje" só aparece fora do dia/mês de hoje e navega para hoje', async () => {
    serveMarks({});
    const first = renderWithSession('/?d=2026-11-30');
    const calendar = await openCalendar();
    fireEvent.click(within(calendar).getByRole('button', { name: 'Hoje' }));
    await waitFor(() => expect(first.router.state.location.search).toBe(`?d=${todayLocal()}`));
    await waitFor(() => expect(screen.queryByText('Novembro de 2026')).toBeNull());
    first.unmount();

    renderWithSession('/');
    const trigger = await screen.findByRole('button', { name: /abrir calendário/ });
    fireEvent.click(trigger);
    const todayCalendar = await screen.findByRole('dialog');
    expect(within(todayCalendar).queryByRole('button', { name: 'Hoje' })).toBeNull();
    fireEvent.click(within(todayCalendar).getByRole('button', { name: 'Próximo mês' }));
    expect(await within(todayCalendar).findByRole('button', { name: 'Hoje' })).toBeTruthy();
  });

  it('offline, mostra as marcas em cache e permite selecionar outro dia', async () => {
    setOnline(false);
    const client = createQueryClient();
    const { from, to } = monthMarksRange('2026-11-30');
    client.setQueryData(queryKeys.me(), me);
    client.setQueryData(queryKeys.day('2026-11-30'), { ...withArchived, date: '2026-11-30' });
    client.setQueryData(queryKeys.dayMarks(from, to), novemberMarks);
    const { router } = renderWithSession('/?d=2026-11-30', { client });
    server.use(
      http.post('*/api/v1/auth/refresh', () => HttpResponse.error()),
      http.get('*/api/v1/days/marks', () => HttpResponse.error()),
      http.get('*/api/v1/days/:date', () => HttpResponse.error()),
    );

    const calendar = await openCalendar();
    expect(
      within(calendar).getByRole('button', { name: /15 de novembro, perto da meta/ }),
    ).toBeTruthy();
    expect(within(calendar).queryByRole('alert')).toBeNull();

    fireEvent.click(within(calendar).getByRole('button', { name: /20 de novembro/ }));
    await waitFor(() => expect(router.state.location.search).toBe('?d=2026-11-20'));
    await waitFor(() => expect(screen.queryByText('Novembro de 2026')).toBeNull());
    client.clear();
  });

  it('offline, navegar para mês sem cache ainda permite selecionar um dia e fechar sem alerta', async () => {
    setOnline(false);
    const client = createQueryClient();
    client.setQueryData(queryKeys.me(), me);
    client.setQueryData(queryKeys.day('2026-11-30'), { ...withArchived, date: '2026-11-30' });
    const { router } = renderWithSession('/?d=2026-11-30', { client });
    server.use(
      http.post('*/api/v1/auth/refresh', () => HttpResponse.error()),
      http.get('*/api/v1/days/marks', () => HttpResponse.error()),
      http.get('*/api/v1/days/:date', () => HttpResponse.error()),
    );

    const calendar = await openCalendar();
    fireEvent.click(within(calendar).getByRole('button', { name: 'Próximo mês' }));
    expect(await within(calendar).findByText('Dezembro de 2026')).toBeTruthy();
    expect(within(calendar).queryByRole('alert')).toBeNull();

    fireEvent.click(within(calendar).getByRole('button', { name: /10 de dezembro/ }));
    await waitFor(() => expect(router.state.location.search).toBe('?d=2026-12-10'));
    await waitFor(() => expect(screen.queryByText('Dezembro de 2026')).toBeNull());
    expect(screen.queryByRole('alert')).toBeNull();
    client.clear();
  });
});
