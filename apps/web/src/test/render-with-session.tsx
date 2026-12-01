import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import type { Me } from '@vega/domain';
import { http, HttpResponse } from 'msw';
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router';
import { createQueryClient } from '~/query/query-client';
import { routes as appRoutes } from '~/router';
import { ThemeProvider } from '~/theme/theme-provider';
import { me as defaultMe } from './fixtures';
import { server } from './server';

/** Token de acesso devolvido pelo refresh simulado. */
export const TEST_ACCESS_TOKEN = 'token-de-teste';

type SessionOptions = {
  /** Usuário da sessão simulada; `null` simula a falta de sessão (refresh responde 401). */
  me?: Me | null;
  /** Rotas montadas; por padrão, as do app (a raiz delas tem o `AuthProvider`). */
  routes?: RouteObject[];
  client?: QueryClient;
};

/**
 * Registra no MSW o `POST /auth/refresh` e o `GET /me` de uma sessão: com `me`, o refresh devolve
 * um token e o `/me` devolve o usuário; com `null`, o refresh responde 401.
 */
export function mockSession(me: Me | null = defaultMe): void {
  if (!me) {
    server.use(
      http.post('*/api/v1/auth/refresh', () =>
        HttpResponse.json(
          { error: { code: 'UNAUTHORIZED', message: 'Sessão inválida' } },
          { status: 401 },
        ),
      ),
    );
    return;
  }
  server.use(
    http.post('*/api/v1/auth/refresh', () => HttpResponse.json({ accessToken: TEST_ACCESS_TOKEN })),
    http.get('*/api/v1/me', () => HttpResponse.json(me)),
  );
}

/**
 * Monta as rotas num roteador em memória, com tema, QueryClient próprio e uma sessão simulada
 * (autenticada por padrão). Os handlers do teste registrados depois deste render têm prioridade.
 */
export function renderWithSession(path = '/', options: SessionOptions = {}) {
  const { me = defaultMe, routes = appRoutes, client = createQueryClient() } = options;
  mockSession(me);
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const result = render(
    <ThemeProvider>
      <QueryClientProvider client={client}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </ThemeProvider>,
  );
  return { ...result, router, client };
}
