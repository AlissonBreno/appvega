import {
  keepPreviousData,
  queryOptions,
  useIsMutating,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import {
  addDays,
  scalePer100,
  sumMacros,
  type BatchResponse,
  type CreateBatchBody,
  type Day,
  type DayMark,
  type Entry,
  type Macros,
} from '@vega/domain';
import { queryKeys, queryPrefixes } from '~/query/keys';
import { queryClient as appQueryClient, STALE_TIME } from '~/query/query-client';
import { apiFetch } from './client';

/**
 * Intervalo estável do mês inteiro, com folga de 6 dias nas pontas: cobre qualquer semana de
 * 7 dias centrada num dia desse mês (inclusive na virada do mês) e o calendário mensal.
 */
export const monthMarksRange = (date: string): { from: string; to: string } => {
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7));
  const firstDay = `${date.slice(0, 7)}-01`;
  const lastDate = new Date(Date.UTC(year, month, 0));
  const lastDay = `${String(lastDate.getUTCFullYear()).padStart(4, '0')}-${String(lastDate.getUTCMonth() + 1).padStart(2, '0')}-${String(lastDate.getUTCDate()).padStart(2, '0')}`;
  return {
    from: addDays(firstDay, -6),
    to: addDays(lastDay, 6),
  };
};

export const dayQuery = (date: string) =>
  queryOptions({
    queryKey: queryKeys.day(date),
    queryFn: ({ signal }) => apiFetch<Day>(`/days/${date}`, { signal }),
    staleTime: STALE_TIME.day,
    refetchOnWindowFocus: true,
  });

export const useDay = (date: string) => useQuery(dayQuery(date));

export const dayMarksQuery = (from: string, to: string) =>
  queryOptions({
    queryKey: queryKeys.dayMarks(from, to),
    queryFn: ({ signal }) =>
      apiFetch<DayMark[]>(`/days/marks?${new URLSearchParams({ from, to })}`, { signal }),
    staleTime: STALE_TIME.day,
    refetchOnWindowFocus: true,
  });

export const useDayMarks = (from: string, to: string) =>
  useQuery({ ...dayMarksQuery(from, to), placeholderData: keepPreviousData });

/** Só uma refeição do dia (nome e emoji no cabeçalho do fluxo), lida do mesmo cache do dia. */
export const useDayMeal = (date: string, mealId: string) =>
  useQuery({ ...dayQuery(date), select: (day: Day) => day.meals.find((meal) => meal.id === mealId) });

/** Pré-carrega um dia (ontem e amanhã, a partir da Home). */
export const prefetchDay = (date: string, client: QueryClient = appQueryClient) =>
  client.prefetchQuery(dayQuery(date));

/** Troca as refeições do dia e recalcula os totais com a mesma fórmula da API. */
const withMeals = (day: Day, meals: Day['meals']): Day => ({
  ...day,
  meals,
  totals: sumMacros(meals.flatMap((meal) => meal.entries)),
});

const mapEntries = (day: Day, fn: (entries: Entry[], mealId: string) => Entry[]): Day =>
  withMeals(
    day,
    day.meals.map((meal) => ({ ...meal, entries: fn(meal.entries, meal.id) })),
  );

/**
 * Escrita otimista em `['day', date]`: cancela a leitura em andamento, guarda o dia atual, aplica
 * `update`; em erro devolve o dia guardado; no fim recarrega o dia do servidor.
 * Escritas sobrepostas no mesmo dia compartilham a `mutationKey`: só a última a terminar recarrega,
 * senão a recarga traria de volta o que outra escrita ainda pendente já tirou da tela.
 */
function useOptimisticDayMutation<TVars, TData>(
  date: string,
  mutationFn: (vars: TVars) => Promise<TData>,
  update: (day: Day, vars: TVars) => Day,
  onSuccess?: (data: TData, vars: TVars) => void,
) {
  const client = useQueryClient();
  const key = queryKeys.day(date);
  return useMutation({
    mutationKey: key,
    mutationFn,
    onMutate: async (vars: TVars) => {
      await client.cancelQueries({ queryKey: key });
      const previous = client.getQueryData<Day>(key);
      if (previous) client.setQueryData<Day>(key, update(previous, vars));
      return { previous };
    },
    // No nível da mutação (e não do `mutate`): roda mesmo se a tela que confirmou já saiu.
    onSuccess,
    onError: (_error, _vars, result) => {
      if (result?.previous) client.setQueryData<Day>(key, result.previous);
    },
    // Durante o onSettled a própria escrita ainda conta como pendente: 1 = só ela.
    onSettled: () =>
      client.isMutating({ mutationKey: key }) === 1
        ? Promise.all([
            client.invalidateQueries({ queryKey: key }),
            client.invalidateQueries({ queryKey: queryPrefixes.dayMarks }),
          ])
        : undefined,
  });
}

/** Item do lote com o que a prévia otimista precisa mostrar (só `foodId` e `grams` vão à API). */
export type ConfirmBatchItem = CreateBatchBody['items'][number] & {
  foodName: string;
  foodEmoji: string;
  per100: Macros;
};
export type ConfirmBatchInput = Omit<CreateBatchBody, 'items'> & { items: ConfirmBatchItem[] };

/**
 * Confirma um lote. `onSuccess` fica na própria mutação: roda mesmo que a tela do lote desmonte
 * antes da resposta (o `onSuccess` de `mutate()` não rodaria).
 */
export const useConfirmBatch = (
  date: string,
  onSuccess?: (data: BatchResponse, vars: ConfirmBatchInput) => void,
) =>
  useOptimisticDayMutation<ConfirmBatchInput, BatchResponse>(
    date,
    ({ id, mealId, items }) =>
      apiFetch<BatchResponse>(`/days/${date}/batches`, {
        method: 'POST',
        json: { id, mealId, items: items.map(({ foodId, grams }) => ({ foodId, grams })) },
      }),
    (day, { id, mealId, items }) =>
      mapEntries(day, (entries, entriesMealId) =>
        entriesMealId !== mealId
          ? entries
          : [
              ...entries,
              ...items.map(
                (item, index): Entry => ({
                  // id PROVISÓRIO (`<batchId>:<i>`, não é uuid): vale só até a recarga do dia
                  // trazer os ids reais. As telas (Task 21) não podem editar nem apagar um registro
                  // com esse id — PATCH/DELETE /entries/:id o rejeitariam.
                  id: `${id}:${index}`,
                  mealId,
                  foodId: item.foodId,
                  foodName: item.foodName,
                  foodEmoji: item.foodEmoji,
                  grams: item.grams,
                  per100: item.per100,
                  ...scalePer100(item.per100, item.grams),
                }),
              ),
            ],
      ),
    onSuccess,
  );

/** Há uma confirmação deste lote em andamento (vista de qualquer tela, montada ou não)? */
export const useIsConfirmingBatch = (date: string, batchId: string | null): boolean =>
  useIsMutating({
    mutationKey: queryKeys.day(date),
    predicate: (mutation) =>
      batchId !== null &&
      (mutation.state.variables as Partial<ConfirmBatchInput> | undefined)?.id === batchId,
  }) > 0;

export type UpdateEntryInput = { id: string; grams: number };

export const useUpdateEntry = (date: string) =>
  useOptimisticDayMutation<UpdateEntryInput, Entry>(
    date,
    ({ id, grams }) => apiFetch<Entry>(`/entries/${id}`, { method: 'PATCH', json: { grams } }),
    (day, { id, grams }) =>
      mapEntries(day, (entries) =>
        entries.map((entry) =>
          entry.id === id ? { ...entry, grams, ...scalePer100(entry.per100, grams) } : entry,
        ),
      ),
  );

export const useDeleteEntry = (date: string) =>
  useOptimisticDayMutation<string, void>(
    date,
    (id) => apiFetch<void>(`/entries/${id}`, { method: 'DELETE' }),
    (day, id) => mapEntries(day, (entries) => entries.filter((entry) => entry.id !== id)),
  );
