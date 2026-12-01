import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { DATE, FOOD_ID, MEAL_ID } from '~/test/fixtures';
import { BatchProvider, useBatchActions, useBatchState, type NewBatchItem } from './batch-context';

const OTHER_MEAL = '0193f0a0-0000-7000-8000-000000000009';

const item: NewBatchItem = {
  foodId: FOOD_ID,
  name: 'Arroz branco cozido',
  emoji: '🍚',
  grams: 150,
  per100: { kcal: 128, carbG: 28.1, proteinG: 2.5, fatG: 0.2 },
  source: 'taco',
};

const useBatch = () => ({ ...useBatchState(), actions: useBatchActions() });

const renderBatch = (mealId: string) =>
  renderHook(useBatch, {
    wrapper: ({ children }: { children: ReactNode }) => (
      <BatchProvider date={DATE} mealId={mealId}>
        {children}
      </BatchProvider>
    ),
  });

const names = (items: { name: string; grams: number }[]) =>
  items.map((i) => `${i.name}:${i.grams}`).join('|');

describe('BatchProvider', () => {
  it('remontar com a mesma data e refeição restaura os itens e o batchId; outra refeição começa vazia', () => {
    const first = renderBatch(MEAL_ID);
    expect(first.result.current.batchId).toBeNull();

    act(() => first.result.current.actions.add(item));
    act(() => first.result.current.actions.add({ ...item, grams: 80 }));
    const { batchId } = first.result.current;
    expect(batchId).toEqual(expect.any(String));
    expect(names(first.result.current.items)).toBe('Arroz branco cozido:150|Arroz branco cozido:80');
    expect(localStorage.getItem(`vega:batch:${DATE}:${MEAL_ID}`)).toContain(batchId!);
    first.unmount();

    const again = renderBatch(MEAL_ID);
    expect(again.result.current.batchId).toBe(batchId);
    expect(names(again.result.current.items)).toBe('Arroz branco cozido:150|Arroz branco cozido:80');
    again.unmount();

    const other = renderBatch(OTHER_MEAL);
    expect(other.result.current.batchId).toBeNull();
    expect(other.result.current.items).toEqual([]);
  });

  it('setGrams e remove mantêm o batchId; clear apaga o lote e o localStorage', () => {
    const { result } = renderBatch(MEAL_ID);
    act(() => result.current.actions.add(item));
    const { batchId } = result.current;
    const key = result.current.items[0]!.key;

    act(() => result.current.actions.setGrams(key, 90));
    expect(names(result.current.items)).toBe('Arroz branco cozido:90');
    act(() => result.current.actions.remove(key));
    expect(result.current.items).toEqual([]);
    expect(result.current.batchId).toBe(batchId);

    act(() => result.current.actions.clear());
    expect(result.current.batchId).toBeNull();
    expect(localStorage.getItem(`vega:batch:${DATE}:${MEAL_ID}`)).toBeNull();
  });

  it('um rascunho corrompido no localStorage é ignorado', () => {
    localStorage.setItem(`vega:batch:${DATE}:${MEAL_ID}`, '{"batchId":1,"items":"x"}');
    const { result } = renderBatch(MEAL_ID);
    expect(result.current.batchId).toBeNull();
    expect(result.current.items).toEqual([]);
  });
});
