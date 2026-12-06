import { renderHook, waitFor } from '@testing-library/react';
import { clear, get } from 'idb-keyval';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useDay, useDayMarks } from '~/api/diary';
import { DATE, day } from '~/test/fixtures';
import { persistWrapper } from '~/test/query';
import { server } from '~/test/server';
import { IOS_HINT_DISMISSED_KEY } from '~/components/shared/ios-install-hint';
import { clearLocalData, LAST_USER_KEY } from './clear-local-data';
import { cacheStore, createIdbPersister, PERSIST_KEY } from './persist';
import { createQueryClient } from './query-client';
import { onlineManager, type QueryClient } from '@tanstack/react-query';

const clients: QueryClient[] = [];
function newClient() {
  const client = createQueryClient();
  clients.push(client);
  return client;
}

const stored = () => get(PERSIST_KEY, cacheStore);

beforeEach(() => clear(cacheStore));
afterEach(() => {
  for (const client of clients.splice(0)) client.clear();
  onlineManager.setOnline(true);
});

/** Um primeiro client busca o dia e o deixa gravado no IndexedDB. */
async function persistDay(persister: ReturnType<typeof createIdbPersister>) {
  server.use(http.get('*/api/v1/days/:date', () => HttpResponse.json(day)));
  const first = renderHook(() => useDay(DATE), {
    wrapper: persistWrapper(newClient(), persister),
  });
  await waitFor(() => expect(first.result.current.isSuccess).toBe(true));
  await waitFor(async () => expect(await stored()).toBeTruthy());
  first.unmount();
}

describe('cache persistido no IndexedDB', () => {
  it('sem rede, um client novo abre o dia restaurado do IndexedDB', async () => {
    const persister = createIdbPersister({ throttleTime: 0 });
    await persistDay(persister);

    let requests = 0;
    server.use(
      http.get('*/api/v1/days/:date', () => {
        requests++;
        return HttpResponse.error();
      }),
    );
    onlineManager.setOnline(false);
    const second = renderHook(() => useDay(DATE), {
      wrapper: persistWrapper(newClient(), persister),
    });
    await waitFor(() => expect(second.result.current.data).toEqual(day));
    expect(requests).toBe(0);
  });

  it('com rede, o dia restaurado aparece e é buscado de novo na abertura (mesmo dentro do staleTime)', async () => {
    // O cache gravado pode ser mais antigo que a última escrita (o persister grava com throttle):
    // recarregar logo depois de confirmar um lote não pode mostrar o dia sem o lote.
    const persister = createIdbPersister({ throttleTime: 0 });
    await persistDay(persister);

    const updated = { ...day, totals: { ...day.totals, kcal: day.totals.kcal + 123 } };
    let requests = 0;
    server.use(
      http.get('*/api/v1/days/:date', () => {
        requests++;
        return HttpResponse.json(updated);
      }),
    );
    const second = renderHook(() => useDay(DATE), {
      wrapper: persistWrapper(newClient(), persister),
    });
    await waitFor(() => expect(second.result.current.data).toEqual(updated));
    expect(requests).toBe(1);
  });

  it('clearLocalData deixa o IndexedDB sem a chave do persister, mesmo após o throttle', async () => {
    server.use(http.get('*/api/v1/days/:date', () => HttpResponse.json(day)));
    const persister = createIdbPersister();
    const client = newClient();
    const hook = renderHook(() => useDay(DATE), { wrapper: persistWrapper(client, persister) });
    await waitFor(() => expect(hook.result.current.isSuccess).toBe(true));
    await waitFor(async () => expect(await stored()).toBeTruthy(), { timeout: 3000 });

    localStorage.setItem('vega:batch:2026-11-30:refeicao', '{"items":[]}');
    localStorage.setItem(LAST_USER_KEY, 'usuario-1');
    localStorage.setItem('vega:theme', 'dark');
    localStorage.setItem(IOS_HINT_DISMISSED_KEY, '1');

    await clearLocalData(client, persister);

    expect(await stored()).toBeUndefined();
    expect(client.getQueryData(['day', DATE])).toBeUndefined();
    expect(localStorage.getItem('vega:batch:2026-11-30:refeicao')).toBeNull();
    expect(localStorage.getItem(LAST_USER_KEY)).toBeNull();
    expect(localStorage.getItem('vega:theme')).toBe('dark');
    // A dica de instalação do iOS é do aparelho, como o tema (spec §11.1): fica.
    expect(localStorage.getItem(IOS_HINT_DISMISSED_KEY)).toBe('1');

    // Uma gravação agendada pelo throttle (1 s) não pode reescrever o cache apagado.
    await new Promise((resolve) => setTimeout(resolve, 1200));
    expect(await stored()).toBeUndefined();
  });

  it('clearLocalData apaga o localStorage mesmo se o IndexedDB falhar', async () => {
    localStorage.setItem('vega:batch:2026-11-30:refeicao', '{"items":[]}');
    localStorage.setItem(LAST_USER_KEY, 'usuario-1');
    localStorage.setItem('vega:theme', 'dark');

    await clearLocalData(newClient(), {
      persistClient: () => undefined,
      restoreClient: () => Promise.resolve(undefined),
      removeClient: () => Promise.reject(new Error('indexeddb')),
    });

    expect(localStorage.getItem('vega:batch:2026-11-30:refeicao')).toBeNull();
    expect(localStorage.getItem(LAST_USER_KEY)).toBeNull();
    expect(localStorage.getItem('vega:theme')).toBe('dark');
  });

  it('day-marks restaurado do IndexedDB serve offline e recarrega com rede na abertura', async () => {
    const persister = createIdbPersister({ throttleTime: 0 });
    const initial = [{ date: DATE, kcal: 448, goalKcal: 2000 }];
    server.use(http.get('*/api/v1/days/marks', () => HttpResponse.json(initial)));

    const first = renderHook(() => useDayMarks('2026-10-26', '2026-12-06'), {
      wrapper: persistWrapper(newClient(), persister),
    });
    await waitFor(() => expect(first.result.current.data).toEqual(initial));
    await waitFor(async () => expect(await stored()).toBeTruthy());
    first.unmount();

    // Sem rede: usa o IndexedDB sem disparar requisição.
    let offlineRequests = 0;
    server.use(
      http.get('*/api/v1/days/marks', () => {
        offlineRequests++;
        return HttpResponse.error();
      }),
    );
    onlineManager.setOnline(false);
    const offline = renderHook(() => useDayMarks('2026-10-26', '2026-12-06'), {
      wrapper: persistWrapper(newClient(), persister),
    });
    await waitFor(() => expect(offline.result.current.data).toEqual(initial));
    expect(offlineRequests).toBe(0);
    offline.unmount();

    // Com rede: onCacheRestored invalida day-marks e busca de novo na abertura.
    onlineManager.setOnline(true);
    const updated = [{ date: DATE, kcal: 1850, goalKcal: 2000 }];
    let onlineRequests = 0;
    server.use(
      http.get('*/api/v1/days/marks', () => {
        onlineRequests++;
        return HttpResponse.json(updated);
      }),
    );
    const online = renderHook(() => useDayMarks('2026-10-26', '2026-12-06'), {
      wrapper: persistWrapper(newClient(), persister),
    });
    await waitFor(() => expect(online.result.current.data).toEqual(updated));
    expect(onlineRequests).toBe(1);
  });
});
