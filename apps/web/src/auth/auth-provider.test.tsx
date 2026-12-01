import { dehydrate, QueryClientProvider } from '@tanstack/react-query';
import { PersistQueryClientProvider, type Persister } from '@tanstack/react-query-persist-client';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { createMemoryRouter, Outlet, RouterProvider, type RouteObject } from 'react-router';
import { describe, expect, it } from 'vitest';
import { queryKeys } from '~/query/keys';
import { CACHE_SCHEMA_VERSION, persistOptions } from '~/query/persist';
import { createQueryClient } from '~/query/query-client';
import { DATE, day, me } from '~/test/fixtures';
import { deferred } from '~/test/query';
import { renderWithSession } from '~/test/render-with-session';
import { server } from '~/test/server';
import { ThemeProvider } from '~/theme/theme-provider';
import { AuthProvider } from './auth-provider';
import { RequireAuth } from './require-auth';
import { useAuth } from './use-auth';

function Protected() {
  const { status, me: user, logout } = useAuth();
  return (
    <>
      <h1>Área protegida</h1>
      <p data-testid="status">{status}</p>
      <p data-testid="name">{user?.name}</p>
      <button type="button" onClick={() => void logout()}>
        Sair
      </button>
    </>
  );
}

const testRoutes: RouteObject[] = [
  {
    element: (
      <AuthProvider>
        <Outlet />
      </AuthProvider>
    ),
    children: [
      { path: 'login', element: <h1>Tela de login</h1> },
      { element: <RequireAuth />, children: [{ path: '/', element: <Protected /> }] },
    ],
  },
];

describe('AuthProvider', () => {
  it('abertura sem internet: com ["me"] no cache restaurado e falha de rede no refresh, fica authenticated', async () => {
    // Cache "persistido" de uma sessão anterior, restaurado só quando o teste liberar.
    const seed = createQueryClient();
    seed.setQueryData(queryKeys.me(), me);
    seed.setQueryData(queryKeys.day(DATE), day);
    const restored = {
      timestamp: Date.now(),
      buster: CACHE_SCHEMA_VERSION,
      clientState: dehydrate(seed),
    };
    const gate = deferred();
    const persister: Persister = {
      persistClient: async () => {},
      restoreClient: async () => {
        await gate.promise;
        return restored;
      },
      removeClient: async () => {},
    };

    let refreshes = 0;
    server.use(
      http.post('*/api/v1/auth/refresh', () => {
        refreshes++;
        return HttpResponse.error();
      }),
    );

    const client = createQueryClient();
    const router = createMemoryRouter(testRoutes, { initialEntries: ['/'] });
    render(
      <ThemeProvider>
        <PersistQueryClientProvider
          client={client}
          persistOptions={{ ...persistOptions, persister }}
        >
          <RouterProvider router={router} />
        </PersistQueryClientProvider>
      </ThemeProvider>,
    );

    // Enquanto o cache não foi restaurado, a sessão não é decidida.
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(refreshes).toBe(0);
    expect(screen.queryByRole('heading', { name: 'Tela de login' })).toBeNull();

    act(() => gate.resolve());
    expect(await screen.findByRole('heading', { name: 'Área protegida' })).toBeTruthy();
    expect(screen.getByTestId('status').textContent).toBe('authenticated');
    expect(screen.getByTestId('name').textContent).toBe('Ana');
    expect(refreshes).toBe(1);
    expect(router.state.location.pathname).toBe('/');
    client.clear();
  });

  it('sem cache e sem rede, vai para o login', async () => {
    server.use(http.post('*/api/v1/auth/refresh', () => HttpResponse.error()));
    const router = createMemoryRouter(testRoutes, { initialEntries: ['/'] });
    render(
      <ThemeProvider>
        <QueryClientProvider client={createQueryClient()}>
          <RouterProvider router={router} />
        </QueryClientProvider>
      </ThemeProvider>,
    );
    expect(await screen.findByRole('heading', { name: 'Tela de login' })).toBeTruthy();
  });

  it('refresh respondendo 401: fica anonymous e a rota protegida redireciona para /login', async () => {
    const { router } = renderWithSession('/', { me: null, routes: testRoutes });
    expect(await screen.findByRole('heading', { name: 'Tela de login' })).toBeTruthy();
    expect(router.state.location.pathname).toBe('/login');
  });

  it('refresh 200: busca o /me, fica authenticated e aplica o tema da conta', async () => {
    renderWithSession('/', { me: { ...me, theme: 'dark' }, routes: testRoutes });
    expect(await screen.findByRole('heading', { name: 'Área protegida' })).toBeTruthy();
    expect(screen.getByTestId('status').textContent).toBe('authenticated');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(localStorage.getItem('vega:theme')).toBe('dark');
  });

  it('logout chama POST /auth/logout, limpa o cache e navega para /login', async () => {
    const { router, client } = renderWithSession('/', { routes: testRoutes });
    let logouts = 0;
    server.use(
      http.post('*/api/v1/auth/logout', () => {
        logouts++;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    expect(await screen.findByRole('heading', { name: 'Área protegida' })).toBeTruthy();
    client.setQueryData(queryKeys.day(DATE), day);

    fireEvent.click(screen.getByRole('button', { name: 'Sair' }));

    expect(await screen.findByRole('heading', { name: 'Tela de login' })).toBeTruthy();
    expect(router.state.location.pathname).toBe('/login');
    expect(logouts).toBe(1);
    await waitFor(() => expect(client.getQueryData(queryKeys.day(DATE))).toBeUndefined());
    expect(client.getQueryData(queryKeys.me())).toBeUndefined();
  });

  it('logout sem rede ainda sai e limpa os dados locais', async () => {
    const { router, client } = renderWithSession('/', { routes: testRoutes });
    server.use(http.post('*/api/v1/auth/logout', () => HttpResponse.error()));
    expect(await screen.findByRole('heading', { name: 'Área protegida' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Sair' }));

    expect(await screen.findByRole('heading', { name: 'Tela de login' })).toBeTruthy();
    expect(router.state.location.pathname).toBe('/login');
    expect(client.getQueryData(queryKeys.me())).toBeUndefined();
  });
});
