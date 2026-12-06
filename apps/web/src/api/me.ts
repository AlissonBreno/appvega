import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  ChangePasswordBody,
  Goals,
  Me,
  PatchMeBody,
  PostGoalsBody,
  Weight,
} from '@vega/domain';
import { queryKeys, queryPrefixes } from '~/query/keys';
import { STALE_TIME } from '~/query/query-client';
import { apiFetch } from './client';

/** Query do usuário logado (também usada pelo `AuthProvider` na abertura). */
export const meQuery = queryOptions({
  queryKey: queryKeys.me(),
  queryFn: ({ signal }) => apiFetch<Me>('/me', { signal }),
  staleTime: STALE_TIME.profile,
});

export const useMe = () => useQuery(meQuery);

/** Metas em vigor na data. */
export const useGoals = (date: string) =>
  useQuery({
    queryKey: queryKeys.goals(date),
    queryFn: ({ signal }) =>
      apiFetch<Goals>(`/me/goals?${new URLSearchParams({ date })}`, { signal }),
    staleTime: STALE_TIME.profile,
  });

export const useWeights = (from: string, to: string) =>
  useQuery({
    queryKey: queryKeys.weights(from, to),
    queryFn: ({ signal }) =>
      apiFetch<Weight[]>(`/me/weights?${new URLSearchParams({ from, to })}`, { signal }),
    staleTime: STALE_TIME.profile,
  });

export function useSaveGoals() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: PostGoalsBody) => apiFetch<Goals>('/me/goals', { method: 'POST', json: body }),
    // O dia e as marcas de progresso trazem as metas em vigor: tudo é recarregado.
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: queryPrefixes.goals }),
        client.invalidateQueries({ queryKey: queryPrefixes.day }),
        client.invalidateQueries({ queryKey: queryPrefixes.dayMarks }),
      ]),
  });
}

export type PutWeightInput = { date: string; weightKg: number };

export function usePutWeight() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ date, weightKg }: PutWeightInput) =>
      apiFetch<Weight>(`/me/weights/${date}`, { method: 'PUT', json: { weightKg } }),
    // O perfil traz o peso mais recente.
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: queryPrefixes.weights }),
        client.invalidateQueries({ queryKey: queryKeys.me() }),
      ]),
  });
}

export function usePatchMe() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: PatchMeBody) => apiFetch<Me>('/me', { method: 'PATCH', json: body }),
    onSuccess: (me) => client.setQueryData(queryKeys.me(), me),
  });
}

export const useChangePassword = () =>
  useMutation({
    mutationFn: (body: ChangePasswordBody) =>
      apiFetch<void>('/auth/password', { method: 'POST', json: body }),
  });
