import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CreateMealBody, Meal, PatchMealBody } from '@vega/domain';
import { queryKeys, queryPrefixes } from '~/query/keys';
import { STALE_TIME } from '~/query/query-client';
import { apiFetch } from './client';

/** Refeições ativas (padrão) ou só as arquivadas. */
export const useMeals = ({ archived = false }: { archived?: boolean } = {}) =>
  useQuery({
    queryKey: queryKeys.meals(archived),
    queryFn: ({ signal }) => apiFetch<Meal[]>(archived ? '/meals?archived=true' : '/meals', { signal }),
    staleTime: STALE_TIME.profile,
  });

/** O dia lista as refeições: toda escrita recarrega as listas e os dias. */
function useMealMutation<TVars, TData>(mutationFn: (vars: TVars) => Promise<TData>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: queryPrefixes.meals }),
        client.invalidateQueries({ queryKey: queryPrefixes.day }),
      ]),
  });
}

export const useCreateMeal = () =>
  useMealMutation((body: CreateMealBody) => apiFetch<Meal>('/meals', { method: 'POST', json: body }));

export type UpdateMealInput = PatchMealBody & { id: string };

export const useUpdateMeal = () =>
  useMealMutation(({ id, ...body }: UpdateMealInput) =>
    apiFetch<Meal>(`/meals/${id}`, { method: 'PATCH', json: body }),
  );

export const useReorderMeals = () =>
  useMealMutation((ids: string[]) =>
    apiFetch<Meal[]>('/meals/order', { method: 'PUT', json: { ids } }),
  );

export const useArchiveMeal = () =>
  useMealMutation((id: string) => apiFetch<Meal>(`/meals/${id}/archive`, { method: 'POST' }));

export const useRestoreMeal = () =>
  useMealMutation((id: string) => apiFetch<Meal>(`/meals/${id}/restore`, { method: 'POST' }));
