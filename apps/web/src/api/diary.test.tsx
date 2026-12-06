import { onlineManager, useIsRestoring } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { Day, DayMark } from '@vega/domain';
import { clear, get } from 'idb-keyval';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useSaveGoals } from '~/api/me';
import { queryKeys } from '~/query/keys';
import { cacheStore, createIdbPersister, PERSIST_KEY } from '~/query/persist';
import { createQueryClient } from '~/query/query-client';
import { DATE, day, ENTRY_A, ENTRY_B, FOOD_ID, MEAL_ID } from '~/test/fixtures';
import { deferred, persistWrapper, queryWrapper } from '~/test/query';
import { server } from '~/test/server';
import {
  monthMarksRange,
  useConfirmBatch,
  useDay,
  useDayMarks,
  useDeleteEntry,
  useUpdateEntry,
} from './diary';

const client = createQueryClient();
afterEach(() => {
  client.clear();
  onlineManager.setOnline(true);
});

const cachedDay = () => client.getQueryData<Day>(queryKeys.day(DATE));
const entryIds = (d: Day | undefined) => d?.meals.flatMap((m) => m.entries.map((e) => e.id));

describe('escritas otimistas no dia', () => {
  it('useDeleteEntry remove o item na hora e devolve o item se o servidor responder 500', async () => {
    client.setQueryData(queryKeys.day(DATE), day);
    const gate = deferred();
    server.use(
      http.delete('*/api/v1/entries/:id', async () => {
        await gate.promise;
        return HttpResponse.json(
          { error: { code: 'INTERNAL', message: 'Erro interno' } },
          { status: 500 },
        );
      }),
    );

    const { result } = renderHook(() => useDeleteEntry(DATE), { wrapper: queryWrapper(client) });
    act(() => result.current.mutate(ENTRY_A));

    await waitFor(() => expect(entryIds(cachedDay())).toEqual([ENTRY_B]));
    expect(cachedDay()?.totals).toEqual({ kcal: 256, carbG: 56.2, proteinG: 5, fatG: 0.4 });

    gate.resolve();
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error).toMatchObject({ status: 500, code: 'INTERNAL' });
    expect(cachedDay()).toEqual(day);
  });

  it('useUpdateEntry recalcula o item e os totais na hora', async () => {
    client.setQueryData(queryKeys.day(DATE), day);
    const gate = deferred();
    server.use(
      http.patch('*/api/v1/entries/:id', async () => {
        await gate.promise;
        return HttpResponse.json(day.meals[0]?.entries[0]);
      }),
    );

    const { result } = renderHook(() => useUpdateEntry(DATE), { wrapper: queryWrapper(client) });
    act(() => result.current.mutate({ id: ENTRY_A, grams: 100 }));

    await waitFor(() => expect(cachedDay()?.meals[0]?.entries[0]?.grams).toBe(100));
    expect(cachedDay()?.meals[0]?.entries[0]).toMatchObject({ kcal: 128, carbG: 28.1 });
    expect(cachedDay()?.totals).toEqual({ kcal: 384, carbG: 84.3, proteinG: 7.5, fatG: 0.6 });
    gate.resolve();
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
  });

  it('offline, useDeleteEntry falha na hora, devolve o item e não guarda a escrita para depois', async () => {
    await clear(cacheStore);
    client.setQueryData(queryKeys.day(DATE), day);
    server.use(http.delete('*/api/v1/entries/:id', () => HttpResponse.error()));

    const { result } = renderHook(
      () => ({ restoring: useIsRestoring(), del: useDeleteEntry(DATE) }),
      { wrapper: persistWrapper(client, createIdbPersister({ throttleTime: 0 })) },
    );
    // A persistência só acompanha o cache depois da restauração.
    await waitFor(() => expect(result.current.restoring).toBe(false));
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    act(() => {
      window.dispatchEvent(new Event('offline'));
      onlineManager.setOnline(false);
    });
    act(() => result.current.del.mutate(ENTRY_A));

    await waitFor(() => expect(result.current.del.isError).toBe(true));
    expect(result.current.del.isPaused).toBe(false);
    expect(result.current.del.error).toMatchObject({ name: 'NetworkError' });
    expect(cachedDay()).toEqual(day);

    // Nenhuma escrita vai para o IndexedDB (nada de fila offline retomada depois).
    await waitFor(async () => {
      const stored = await get<string>(PERSIST_KEY, cacheStore);
      expect(stored).toBeTruthy();
      expect(JSON.parse(stored ?? '{}').clientState.mutations).toEqual([]);
    });
  });

  it('dois deletes sobrepostos: o fim do primeiro não traz de volta o item do segundo', async () => {
    let serverDay: Day = day;
    const without = (d: Day, id: string): Day => ({
      ...d,
      meals: d.meals.map((m) => ({ ...m, entries: m.entries.filter((e) => e.id !== id) })),
    });
    const gates: Record<string, ReturnType<typeof deferred>> = {
      [ENTRY_A]: deferred(),
      [ENTRY_B]: deferred(),
    };
    server.use(
      http.get('*/api/v1/days/:date', () => HttpResponse.json(serverDay)),
      http.delete('*/api/v1/entries/:id', async ({ params }) => {
        const id = String(params.id);
        await gates[id]?.promise;
        serverDay = without(serverDay, id);
        return new HttpResponse(null, { status: 204 });
      }),
    );

    const { result } = renderHook(
      () => ({ day: useDay(DATE), first: useDeleteEntry(DATE), second: useDeleteEntry(DATE) }),
      { wrapper: queryWrapper(client) },
    );
    await waitFor(() => expect(result.current.day.isSuccess).toBe(true));

    act(() => result.current.first.mutate(ENTRY_A));
    act(() => result.current.second.mutate(ENTRY_B));
    await waitFor(() => expect(entryIds(cachedDay())).toEqual([]));

    gates[ENTRY_A]?.resolve();
    await waitFor(() => expect(result.current.first.isSuccess).toBe(true));
    // Uma recarga agora traria ENTRY_B de volta (o servidor ainda não o apagou).
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(entryIds(cachedDay())).toEqual([]);
    expect(result.current.second.isPending).toBe(true);

    gates[ENTRY_B]?.resolve();
    await waitFor(() => expect(result.current.second.isSuccess).toBe(true));
    await waitFor(() => expect(result.current.day.isFetching).toBe(false));
    expect(entryIds(cachedDay())).toEqual([]);
  });
});

describe('marcas do mês (day-marks)', () => {
  it('monthMarksRange devolve o intervalo estável do dia 1 menos 6 até o último dia mais 6', () => {
    expect(monthMarksRange('2026-11-01')).toEqual({ from: '2026-10-26', to: '2026-12-06' });
    expect(monthMarksRange('2026-11-15')).toEqual({ from: '2026-10-26', to: '2026-12-06' });
    expect(monthMarksRange('2026-11-30')).toEqual({ from: '2026-10-26', to: '2026-12-06' });
    // Virada de ano e fevereiro (comum e bissexto).
    expect(monthMarksRange('2026-12-10')).toEqual({ from: '2026-11-25', to: '2027-01-06' });
    expect(monthMarksRange('2026-01-05')).toEqual({ from: '2025-12-26', to: '2026-02-06' });
    expect(monthMarksRange('2026-02-14')).toEqual({ from: '2026-01-26', to: '2026-03-06' });
    expect(monthMarksRange('2024-02-14')).toEqual({ from: '2024-01-26', to: '2024-03-06' });
  });

  it('confirmar lote, editar, excluir e salvar meta invalidam day-marks', async () => {
    const { from, to } = monthMarksRange(DATE);
    let marksCalls = 0;
    const marks: DayMark[] = [{ date: DATE, kcal: 448, goalKcal: 2000 }];
    server.use(
      http.get('*/api/v1/days/marks', () => {
        marksCalls++;
        return HttpResponse.json(marks);
      }),
      http.get('*/api/v1/days/:date', () => HttpResponse.json(day)),
      http.post('*/api/v1/days/:date/batches', () =>
        HttpResponse.json({ batchId: '0193f0a0-0000-7000-8000-000000000401', entries: [] }, { status: 201 }),
      ),
      http.patch('*/api/v1/entries/:id', () => HttpResponse.json(day.meals[0]?.entries[0])),
      http.delete('*/api/v1/entries/:id', () => new HttpResponse(null, { status: 204 })),
      http.post('*/api/v1/me/goals', () => HttpResponse.json(day.goals)),
    );

    const { result } = renderHook(
      () => ({
        marks: useDayMarks(from, to),
        confirm: useConfirmBatch(DATE),
        update: useUpdateEntry(DATE),
        del: useDeleteEntry(DATE),
        saveGoals: useSaveGoals(),
      }),
      { wrapper: queryWrapper(client) },
    );

    await waitFor(() => expect(result.current.marks.isSuccess).toBe(true));
    expect(marksCalls).toBe(1);

    act(() =>
      result.current.confirm.mutate({
        id: '0193f0a0-0000-7000-8000-000000000401',
        mealId: MEAL_ID,
        items: [
          {
            foodId: FOOD_ID,
            grams: 100,
            foodName: 'Arroz',
            foodEmoji: '🍚',
            per100: { kcal: 128, carbG: 28.1, proteinG: 2.5, fatG: 0.2 },
          },
        ],
      }),
    );
    await waitFor(() => expect(marksCalls).toBe(2));

    act(() => result.current.update.mutate({ id: ENTRY_A, grams: 120 }));
    await waitFor(() => expect(marksCalls).toBe(3));

    act(() => result.current.del.mutate(ENTRY_A));
    await waitFor(() => expect(marksCalls).toBe(4));

    act(() =>
      result.current.saveGoals.mutate({
        effectiveFrom: DATE,
        kcal: 2200,
        carbG: 250,
        proteinG: 120,
        fatG: 60,
      }),
    );
    await waitFor(() => expect(marksCalls).toBe(5));
  });
});
