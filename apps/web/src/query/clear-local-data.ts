import type { QueryClient } from '@tanstack/react-query';
import type { Persister } from '@tanstack/react-query-persist-client';
import { persister as appPersister } from './persist';
import { queryClient as appQueryClient } from './query-client';

/** Id do último usuário que entrou neste aparelho. */
export const LAST_USER_KEY = 'vega:last-user';

/** Prefixo das cópias do lote em andamento no `localStorage`. */
export const BATCH_KEY_PREFIX = 'vega:batch:';

function removeLocalKeys(): void {
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith(BATCH_KEY_PREFIX)) keys.push(key);
    }
    for (const key of keys) localStorage.removeItem(key);
    localStorage.removeItem(LAST_USER_KEY);
  } catch {
    // localStorage bloqueado: não há o que limpar
  }
}

/**
 * Apaga os dados locais (logout ou troca de usuário): cancela as queries, limpa o cache em memória,
 * apaga o cache do IndexedDB e remove do `localStorage` os lotes (`vega:batch:*`) e o último usuário.
 * O tema e a dica de instalação do iOS (`vega:ios-hint-dismissed`) ficam: são do aparelho.
 */
export async function clearLocalData(
  client: QueryClient = appQueryClient,
  persister: Persister = appPersister,
): Promise<void> {
  // Cada passo é independente: uma falha no IndexedDB não pode deixar o localStorage intacto.
  try {
    await client.cancelQueries();
  } catch {
    // a limpeza segue
  }
  try {
    client.clear();
  } catch {
    // a limpeza segue
  }
  try {
    await persister.removeClient();
  } catch {
    // a limpeza segue
  }
  removeLocalKeys();
}

/**
 * Chamado no login (Task 18): se o usuário não é o último deste aparelho (ou não há registro dele),
 * apaga os dados locais antes de guardar o novo id. Sem registro, o cache pode ser de qualquer um.
 */
export async function rememberUser(
  userId: string,
  client: QueryClient = appQueryClient,
  persister: Persister = appPersister,
): Promise<void> {
  let last: string | null = null;
  try {
    last = localStorage.getItem(LAST_USER_KEY);
  } catch {
    // sem localStorage: trata como aparelho novo
  }
  if (last !== userId) await clearLocalData(client, persister);
  try {
    localStorage.setItem(LAST_USER_KEY, userId);
  } catch {
    // sem localStorage: nada a lembrar
  }
}
