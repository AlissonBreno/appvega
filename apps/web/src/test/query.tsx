import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { PersistQueryClientProvider, type Persister } from '@tanstack/react-query-persist-client';
import type { ReactNode } from 'react';
import { onCacheRestored, persistOptions } from '~/query/persist';

/** Wrapper de `renderHook`/`render` com um QueryClient próprio do teste. */
export function queryWrapper(client: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
}

/** Wrapper com persistência, igual ao `main.tsx`, mas com o persister do teste. */
export function persistWrapper(client: QueryClient, persister: Persister) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <PersistQueryClientProvider
        client={client}
        persistOptions={{ ...persistOptions, persister }}
        onSuccess={() => onCacheRestored(client)}
      >
        {children}
      </PersistQueryClientProvider>
    );
  };
}

/** Promise controlada de fora, para segurar uma resposta do MSW. */
export function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}
