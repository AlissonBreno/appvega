import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import type { QueryClient } from '@tanstack/react-query';
import type {
  PersistedClient,
  Persister,
  PersistQueryClientOptions,
} from '@tanstack/react-query-persist-client';
import { createStore, del, get, set } from 'idb-keyval';
import { queryPrefixes } from './keys';
import { CACHE_MAX_AGE } from './query-client';

/** Muda só quando o formato do cache mudar; um valor diferente descarta o cache salvo. */
export const CACHE_SCHEMA_VERSION = 'v1';

/** Chave do cache do TanStack Query no IndexedDB. */
export const PERSIST_KEY = 'vega:query-cache';

/** Banco próprio do app no IndexedDB. */
export const cacheStore = createStore('vega', 'cache');

const isEmpty = (client: PersistedClient): boolean =>
  client.clientState.queries.length === 0 && client.clientState.mutations.length === 0;

/**
 * Persister no IndexedDB (via idb-keyval). Um cache vazio vira `''` e apaga a chave em vez de
 * gravá-la: assim a gravação que o throttle atrasa para depois de um `clearLocalData()` (com o
 * cache já vazio) não recria a chave.
 */
export function createIdbPersister({ throttleTime = 1000 }: { throttleTime?: number } = {}) {
  return createAsyncStoragePersister({
    storage: {
      getItem: (key) => get<string>(key, cacheStore),
      setItem: (key, value) => (value ? set(key, value, cacheStore) : del(key, cacheStore)),
      removeItem: (key) => del(key, cacheStore),
    },
    key: PERSIST_KEY,
    throttleTime,
    serialize: (client) => (isEmpty(client) ? '' : JSON.stringify(client)),
  });
}

/** Persister do app. */
export const persister: Persister = createIdbPersister();

export const persistOptions: Omit<PersistQueryClientOptions, 'queryClient'> = {
  persister,
  maxAge: CACHE_MAX_AGE,
  buster: CACHE_SCHEMA_VERSION,
  // Só leituras vão para o IndexedDB: uma escrita nunca é retomada depois de recarregar o app.
  dehydrateOptions: { shouldDehydrateMutation: () => false },
};

/**
 * Depois de restaurar o cache (`onSuccess` do `PersistQueryClientProvider`): os dias restaurados
 * viram "velhos" e são buscados de novo quando a Home os mostra (spec §9: o dia recarrega ao
 * voltar para o app). O cache gravado pode ser anterior à última escrita, porque o persister grava
 * com throttle; sem isto, recarregar logo depois de confirmar um lote mostraria o dia sem ele até
 * o `staleTime` vencer. Sem rede, a busca fica pausada e o dia restaurado continua na tela.
 */
export const onCacheRestored = async (client: QueryClient): Promise<void> => {
  await Promise.all([
    client.invalidateQueries({ queryKey: queryPrefixes.day, refetchType: 'none' }),
    client.invalidateQueries({ queryKey: queryPrefixes.dayMarks, refetchType: 'none' }),
  ]);
};
