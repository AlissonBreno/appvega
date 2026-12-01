import { act, renderHook, waitFor } from '@testing-library/react';
import type { Day } from '@vega/domain';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it } from 'vitest';
import { queryKeys } from '~/query/keys';
import { createQueryClient } from '~/query/query-client';
import { DATE, day, ENTRY_A, ENTRY_B } from '~/test/fixtures';
import { deferred, queryWrapper } from '~/test/query';
import { server } from '~/test/server';
import { useDeleteEntry, useUpdateEntry } from './diary';

const client = createQueryClient();
afterEach(() => client.clear());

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
});
