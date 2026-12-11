import {
  keepPreviousData,
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import {
  normalizeText,
  type EmojiSuggestion,
  type FoodDetail,
  type FoodListItem,
  type NutrientLookupQuota,
  type NutrientLookupResponse,
  type UpsertFoodBody,
} from '@vega/domain';
import { useDebouncedValue } from '~/hooks/use-debounced-value';
import { queryKeys, queryPrefixes } from '~/query/keys';
import { queryClient as appQueryClient, STALE_TIME } from '~/query/query-client';
import { apiFetch } from './client';

/** Espera depois da última tecla antes de buscar. */
export const SEARCH_DEBOUNCE_MS = 250;
/** Mínimo de letras (após normalizar) para buscar por termo. */
export const SEARCH_MIN_CHARS = 2;

export type FoodSearchParams = { q: string; favorites?: boolean };

export function useFoodSearch({ q, favorites = false }: FoodSearchParams) {
  return useFoodSearchNow({ q: useDebouncedValue(q, SEARCH_DEBOUNCE_MS), favorites });
}

/**
 * Busca já com o termo final, sem espera: para quem faz a própria espera de 250 ms e precisa saber
 * qual termo os resultados respondem.
 */
export function useFoodSearchNow({ q, favorites = false }: FoodSearchParams) {
  const term = normalizeText(q);
  return useQuery({
    queryKey: queryKeys.foods(term, favorites),
    queryFn: ({ signal }) => {
      const params = new URLSearchParams();
      if (term) params.set('q', term);
      if (favorites) params.set('favorites', 'true');
      return apiFetch<FoodListItem[]>(`/foods?${params}`, { signal });
    },
    enabled: favorites || term.length >= SEARCH_MIN_CHARS,
    staleTime: STALE_TIME.search,
    placeholderData: keepPreviousData,
  });
}

export const foodQuery = (id: string) =>
  queryOptions({
    queryKey: queryKeys.food(id),
    queryFn: ({ signal }) => apiFetch<FoodDetail>(`/foods/${id}`, { signal }),
    staleTime: STALE_TIME.food,
  });

export const useFood = (id: string) => useQuery(foodQuery(id));

/** Pré-carrega o detalhe ao tocar no item da lista. */
export const prefetchFood = (id: string, client: QueryClient = appQueryClient) =>
  client.prefetchQuery(foodQuery(id));

/** Emoji sugerido para o nome digitado no cadastro de alimento. */
export function useEmojiSuggestion(name: string) {
  const term = useDebouncedValue(name.trim(), SEARCH_DEBOUNCE_MS);
  return useQuery({
    queryKey: queryKeys.emoji(term),
    queryFn: ({ signal }) =>
      apiFetch<EmojiSuggestion>(`/foods/emoji-suggestion?${new URLSearchParams({ name: term })}`, {
        signal,
      }),
    enabled: normalizeText(term).length >= SEARCH_MIN_CHARS,
    staleTime: STALE_TIME.food,
    placeholderData: keepPreviousData,
  });
}

export type ToggleFavoriteInput = { id: string; favorite: boolean };

/** Favorita ou desfavorita na hora nas listas e no detalhe; em erro, volta como estava. */
export function useToggleFavorite() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, favorite }: ToggleFavoriteInput) =>
      apiFetch<void>(`/foods/${id}/favorite`, { method: favorite ? 'PUT' : 'DELETE' }),
    onMutate: async ({ id, favorite }: ToggleFavoriteInput) => {
      await Promise.all([
        client.cancelQueries({ queryKey: queryPrefixes.foods }),
        client.cancelQueries({ queryKey: queryKeys.food(id) }),
      ]);
      const lists = client.getQueriesData<FoodListItem[]>({ queryKey: queryPrefixes.foods });
      const detail = client.getQueryData<FoodDetail>(queryKeys.food(id));
      client.setQueriesData<FoodListItem[]>({ queryKey: queryPrefixes.foods }, (list) =>
        list?.map((food) => (food.id === id ? { ...food, isFavorite: favorite } : food)),
      );
      if (detail) client.setQueryData(queryKeys.food(id), { ...detail, isFavorite: favorite });
      return { lists, detail };
    },
    onError: (_error, { id }, result) => {
      for (const [key, list] of result?.lists ?? []) client.setQueryData(key, list);
      if (result?.detail) client.setQueryData(queryKeys.food(id), result.detail);
    },
    onSettled: (_data, _error, { id }) =>
      Promise.all([
        client.invalidateQueries({ queryKey: queryPrefixes.foods }),
        client.invalidateQueries({ queryKey: queryKeys.food(id) }),
      ]),
  });
}

export function useCreateFood() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: UpsertFoodBody) =>
      apiFetch<FoodDetail>('/foods', { method: 'POST', json: body }),
    onSuccess: (food) => {
      client.setQueryData(queryKeys.food(food.id), food);
      return client.invalidateQueries({ queryKey: queryPrefixes.foods });
    },
  });
}

export type UpdateFoodInput = { id: string; body: UpsertFoodBody };

export function useUpdateFood() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: UpdateFoodInput) =>
      apiFetch<FoodDetail>(`/foods/${id}`, { method: 'PATCH', json: body }),
    onSuccess: (food) => {
      client.setQueryData(queryKeys.food(food.id), food);
      // Os registros do dia mostram nome e emoji do alimento.
      return Promise.all([
        client.invalidateQueries({ queryKey: queryPrefixes.foods }),
        client.invalidateQueries({ queryKey: queryPrefixes.day }),
      ]);
    },
  });
}

export function useDeleteFood() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiFetch<void>(`/foods/${id}`, { method: 'DELETE' }),
    onSuccess: (_data, id) => {
      client.removeQueries({ queryKey: queryKeys.food(id) });
      return client.invalidateQueries({ queryKey: queryPrefixes.foods });
    },
  });
}

export const useNutrientLookupQuota = (enabled = true) =>
  useQuery({
    queryKey: queryKeys.nutrientLookupQuota(),
    queryFn: ({ signal }) => apiFetch<NutrientLookupQuota>('/foods/nutrient-lookup-quota', { signal }),
    enabled,
  });

export const useLookupNutrients = () => {
  return useMutation({
    mutationFn: (name: string) =>
      apiFetch<NutrientLookupResponse>('/foods/nutrient-lookup', {
        method: 'POST',
        json: { name },
      }),
  });
};
