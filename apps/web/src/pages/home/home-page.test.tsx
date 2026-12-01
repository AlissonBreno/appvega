import { onlineManager } from '@tanstack/react-query';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { Day } from '@vega/domain';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { todayLocal } from '@vega/domain';
import { formatKcal } from '~/lib/format';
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

afterEach(() => {
  vi.restoreAllMocks();
  // O evento 'offline' de um teste muda o estado global do TanStack Query.
  onlineManager.setOnline(true);
});

describe('Home', () => {
  it('mostra o progresso do dia em texto, a data e uma refeição arquivada com registros', async () => {
    serveDays();
    renderWithSession(`/?d=${DATE}`);

    expect(await screen.findByText(formatKcal(1108))).toBeTruthy();
    expect(screen.getByText(formatKcal(2000))).toBeTruthy();
    expect(screen.getByText('Carboidratos').parentElement?.textContent).toContain('120 g');
    const h1 = screen.getAllByRole('heading', { level: 1 });
    expect(h1).toHaveLength(1);
    expect(h1[0]?.textContent).toBe('VEGA');
    expect(screen.getByText('Segunda-feira, 30 de novembro')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: /Almoço/ })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: /Ceia antiga/ })).toBeTruthy();
    expect(screen.getByText('Leite')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Adicionar alimento ao Almoço' }).getAttribute('href')).toBe(
      `/refeicao/${MEAL_ID}/buscar?d=${DATE}`,
    );
    expect(screen.getAllByRole('link', { name: /Editar Arroz branco cozido/ })).toHaveLength(2);
  });

  it('todo link da Home tem o texto visível dentro do nome acessível (WCAG 2.5.3)', async () => {
    serveDays();
    renderWithSession(`/?d=${DATE}`);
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

  it('o seletor de semana marca o dia atual e navega com ?d=', async () => {
    serveDays();
    const { router } = renderWithSession(`/?d=${DATE}`);
    const current = await screen.findByRole('link', { current: 'date' });
    expect(current.textContent).toContain('30');
    fireEvent.click(screen.getByRole('link', { name: /Terça-feira, 1 de dezembro/ }));
    await waitFor(() => expect(router.state.location.search).toBe('?d=2026-12-01'));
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

  it('remover pede confirmação no card; confirmar faz o DELETE e o item some na hora', async () => {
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
    await screen.findByText(formatKcal(1108));

    fireEvent.click(screen.getAllByRole('button', { name: /^Remover Arroz branco cozido/ })[0]!);
    const card = screen.getByRole('heading', { level: 2, name: /Almoço/ }).closest('section')!;
    expect(within(card).getByText('Remover este alimento?')).toBeTruthy();

    fireEvent.click(within(card).getByRole('button', { name: 'Remover' }));
    await waitFor(() => expect(within(card).queryByText(/150 g/)).toBeNull());
    expect(deleted).toEqual([ENTRY_A]);
    expect(within(card).getByText(/200 g/)).toBeTruthy();
    await act(async () => gate.resolve());
  });

  it('cancelar a confirmação mantém o item', async () => {
    serveDays();
    renderWithSession(`/?d=${DATE}`);
    await screen.findByText(formatKcal(1108));
    fireEvent.click(screen.getAllByRole('button', { name: /^Remover Arroz/ })[0]!);
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByText('Remover este alimento?')).toBeNull();
    expect(within(screen.getByRole('heading', { level: 2, name: /Almoço/ }).closest('section')!).getByText(/150 g/)).toBeTruthy();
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
    expect(await screen.findByText('Feijão')).toBeTruthy();
    expect(screen.queryByRole('link', { name: /Editar Feijão/ })).toBeNull();
    const remove = screen.getByRole('button', { name: /^Remover Feijão/ });
    expect((remove as HTMLButtonElement).disabled).toBe(true);
  });

  it('offline, os botões "+" e de remover ficam desabilitados', async () => {
    serveDays();
    renderWithSession(`/?d=${DATE}`);
    await screen.findByText(formatKcal(1108));

    act(() => {
      setOnline(false);
      window.dispatchEvent(new Event('offline'));
    });

    const add = await screen.findByRole('button', {
      name: 'Adicionar alimento ao Almoço (indisponível offline)',
    });
    expect((add as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByRole('link', { name: /Adicionar alimento/ })).toBeNull();
    for (const button of screen.getAllByRole('button', { name: /^Remover / })) {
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

    expect(await screen.findByText(formatKcal(1108))).toBeTruthy();
    expect(screen.getAllByText('Arroz branco cozido').length).toBeGreaterThan(0);
    expect(screen.getByText(/Você está offline/)).toBeTruthy();
    client.clear();
  });

  it('hoje tem um rótulo visível no seletor de semana, além da cor', async () => {
    serveDays();
    renderWithSession('/');
    const nav = await screen.findByRole('navigation', { name: 'Semana' });
    expect(within(nav).getByText('hoje')).toBeTruthy();
  });

  it('a confirmação recebe o foco ao abrir; ao confirmar, o foco vai para o título da refeição', async () => {
    serveDays();
    server.use(http.delete('*/api/v1/entries/:id', () => new HttpResponse(null, { status: 204 })));
    renderWithSession(`/?d=${DATE}`);
    await screen.findByText(formatKcal(1108));
    fireEvent.click(screen.getAllByRole('button', { name: /^Remover Arroz/ })[0]!);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Cancelar' }));

    fireEvent.click(screen.getByRole('button', { name: 'Remover' }));
    const heading = screen.getByRole('heading', { level: 2, name: /Almoço/ });
    await waitFor(() => expect(document.activeElement).toBe(heading));
  });
});
