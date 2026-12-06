import { renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it } from 'vitest';
import { createQueryClient } from '~/query/query-client';
import { arroz } from '~/test/fixtures';
import { queryWrapper } from '~/test/query';
import { server } from '~/test/server';
import { useFoodSearch } from './foods';

const client = createQueryClient();
afterEach(() => client.clear());

type Props = { q: string; favorites?: boolean };

function renderSearch(initialProps: Props) {
  return renderHook((props: Props) => useFoodSearch(props), {
    initialProps,
    wrapper: queryWrapper(client),
  });
}

describe('useFoodSearch', () => {
  it('"arr" seguido de "arroz" em menos de 250 ms faz uma única requisição', async () => {
    const queries: (string | null)[] = [];
    server.use(
      http.get('*/api/v1/foods', ({ request }) => {
        queries.push(new URL(request.url).searchParams.get('q'));
        return HttpResponse.json([arroz]);
      }),
    );

    // Campo vazio ao abrir; o usuário digita "arr" e, logo depois, "arroz".
    const { result, rerender } = renderSearch({ q: '' });
    rerender({ q: 'arr' });
    rerender({ q: 'arroz' });

    await waitFor(() => expect(result.current.data).toEqual([arroz]));
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(queries).toEqual(['arroz']);
  });

  it('cancela a busca pendente por "arroz" quando o termo muda para "feijao"', async () => {
    const signals = new Map<string, AbortSignal>();
    server.use(
      http.get('*/api/v1/foods', async ({ request }) => {
        const q = new URL(request.url).searchParams.get('q') ?? '';
        signals.set(q, request.signal);
        if (q === 'arroz') {
          // Fica pendente até ser cancelada.
          await new Promise((resolve) => request.signal.addEventListener('abort', resolve));
        }
        return HttpResponse.json([]);
      }),
    );

    const { result, rerender } = renderSearch({ q: 'arroz' });
    await waitFor(() => expect(signals.has('arroz')).toBe(true));
    rerender({ q: 'feijao' });

    await waitFor(() => expect(signals.has('feijao')).toBe(true));
    await waitFor(() => expect(result.current.data).toEqual([]));
    expect(signals.get('arroz')?.aborted).toBe(true);
  });

  it('não busca com menos de 2 letras, mas busca os favoritos sem termo', async () => {
    const requests: string[] = [];
    server.use(
      http.get('*/api/v1/foods', ({ request }) => {
        requests.push(new URL(request.url).search);
        return HttpResponse.json([arroz]);
      }),
    );

    const { result, rerender } = renderSearch({ q: ' a ' });
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(requests).toEqual([]);
    expect(result.current.fetchStatus).toBe('idle');

    rerender({ q: '', favorites: true });
    await waitFor(() => expect(result.current.data).toEqual([arroz]));
    expect(requests).toHaveLength(1);
    expect(new URLSearchParams(requests[0]).get('favorites')).toBe('true');
  });
});
