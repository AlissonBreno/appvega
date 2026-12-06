import { newId, type FoodSource, type Macros } from '@vega/domain';
import { createContext, use, useState, useSyncExternalStore, type ReactNode } from 'react';

/** Item do lote: o que a tela mostra e o que a confirmação envia (`foodId`, `grams`). */
export type BatchItem = {
  key: string;
  foodId: string;
  name: string;
  emoji: string;
  grams: number;
  per100: Macros;
  source: FoodSource;
};
export type NewBatchItem = Omit<BatchItem, 'key'>;

export type BatchState = { batchId: string | null; items: BatchItem[] };

export type BatchActions = {
  add: (item: NewBatchItem) => void;
  setGrams: (key: string, grams: number) => void;
  remove: (key: string) => void;
  clear: () => void;
};

const EMPTY: BatchState = { batchId: null, items: [] };

/** Chave do rascunho no `localStorage` (spec §11.1: só o rascunho do lote, entre outros). */
export const batchStorageKey = (date: string, mealId: string) => `vega:batch:${date}:${mealId}`;

const isMacros = (value: unknown): value is Macros =>
  typeof value === 'object' &&
  value !== null &&
  ['kcal', 'carbG', 'proteinG', 'fatG'].every(
    (field) => typeof (value as Record<string, unknown>)[field] === 'number',
  );

const isItem = (value: unknown): value is BatchItem => {
  if (typeof value !== 'object' || value === null) return false;
  const item = value as Record<string, unknown>;
  return (
    ['key', 'foodId', 'name', 'emoji', 'source'].every((field) => typeof item[field] === 'string') &&
    typeof item.grams === 'number' &&
    isMacros(item.per100)
  );
};

/** Lê o rascunho; qualquer coisa fora do formato (ou storage indisponível) vira lote vazio. */
function load(storageKey: string): BatchState {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return EMPTY;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return EMPTY;
    const { batchId, items } = parsed as Record<string, unknown>;
    if (typeof batchId !== 'string' || !Array.isArray(items) || !items.every(isItem)) return EMPTY;
    return { batchId, items };
  } catch {
    return EMPTY;
  }
}

function save(storageKey: string, state: BatchState): void {
  try {
    if (state.batchId === null) localStorage.removeItem(storageKey);
    else localStorage.setItem(storageKey, JSON.stringify(state));
  } catch {
    // Sem storage (modo privado, cota): o lote continua na memória enquanto o fluxo estiver aberto.
  }
}

/**
 * Store do lote de uma (data, refeição). As ações gravam no `localStorage` na hora, e não num
 * efeito: assim "limpar e sair" (que desmonta o provider no mesmo clique) não deixa rascunho velho.
 */
function createBatchStore(storageKey: string) {
  let state = load(storageKey);
  const listeners = new Set<() => void>();
  const set = (next: BatchState) => {
    state = next;
    save(storageKey, next);
    for (const listener of listeners) listener();
  };
  const actions: BatchActions = {
    // O id do lote nasce com o primeiro item e só some no clear() (spec §9, D2).
    add: (item) =>
      set({ batchId: state.batchId ?? newId(), items: [...state.items, { ...item, key: newId() }] }),
    setGrams: (key, grams) =>
      set({ ...state, items: state.items.map((it) => (it.key === key ? { ...it, grams } : it)) }),
    remove: (key) => set({ ...state, items: state.items.filter((it) => it.key !== key) }),
    clear: () => set(EMPTY),
  };
  return {
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot: () => state,
    actions,
  };
}

// Dados e ações em contextos separados: quem só dispara ações não renderiza de novo a cada item.
const BatchStateContext = createContext<BatchState | null>(null);
const BatchActionsContext = createContext<BatchActions | null>(null);

type ProviderProps = { date: string; mealId: string; children: ReactNode };

/**
 * Lote da refeição enquanto o fluxo está aberto, espelhado em `vega:batch:<date>:<mealId>` para
 * sobreviver a recarregamento. Quem usa deve remontá-lo (`key`) ao trocar de data ou refeição.
 */
export function BatchProvider({ date, mealId, children }: ProviderProps) {
  const [store] = useState(() => createBatchStore(batchStorageKey(date, mealId)));
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot);
  return (
    <BatchActionsContext value={store.actions}>
      <BatchStateContext value={state}>{children}</BatchStateContext>
    </BatchActionsContext>
  );
}

export function useBatchState(): BatchState {
  const value = use(BatchStateContext);
  if (!value) throw new Error('useBatchState fora do BatchProvider');
  return value;
}

export function useBatchActions(): BatchActions {
  const value = use(BatchActionsContext);
  if (!value) throw new Error('useBatchActions fora do BatchProvider');
  return value;
}
