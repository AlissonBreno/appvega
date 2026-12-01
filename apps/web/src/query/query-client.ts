import { QueryClient } from '@tanstack/react-query';
import { ApiRequestError } from '~/api/client';

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Quanto o cache persistido vale (e por quanto as queries ficam na memória sem uso). */
export const CACHE_MAX_AGE = 7 * DAY;

/** `staleTime` por recurso (spec §9 "Dados e desempenho"). */
export const STALE_TIME = {
  day: 30 * SECOND,
  profile: 5 * MINUTE,
  search: 5 * MINUTE,
  food: HOUR,
} as const;

const READ_RETRIES = 2;

/** Leituras tentam de novo até 2 vezes; um 4xx não muda com uma nova tentativa. */
const retryRead = (failureCount: number, error: unknown): boolean =>
  failureCount < READ_RETRIES && !(error instanceof ApiRequestError && error.status < 500);

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // gcTime ≥ maxAge do persister, senão as queries somem do cache antes de serem restauradas.
        gcTime: CACHE_MAX_AGE,
        retry: retryRead,
      },
      // Escritas nunca tentam de novo nem esperam a rede voltar: offline, falham na hora com
      // NetworkError (e o otimista volta atrás) em vez de pausar e virar uma fila offline.
      mutations: { retry: 0, networkMode: 'always' },
    },
  });
}

/** QueryClient do app (o `main.tsx` o entrega ao `PersistQueryClientProvider`). */
export const queryClient = createQueryClient();
