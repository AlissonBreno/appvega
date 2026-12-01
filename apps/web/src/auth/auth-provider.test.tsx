import { dehydrate, QueryClientProvider } from '@tanstack/react-query';
import { PersistQueryClientProvider, type Persister } from '@tanstack/react-query-persist-client';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { createMemoryRouter, Outlet, RouterProvider, type RouteObject } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiFetch } from '~/api/client';
import { queryKeys } from '~/query/keys';
import { CACHE_SCHEMA_VERSION, persister as appPersister, persistOptions } from '~/query/persist';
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
  const { status, me: user, login, logout } = useAuth();
  return (
    <>
      <h1>Área protegida</h1>
      <p data-testid="status">{status}</p>
      <p data-testid="name">{user?.name}</p>
      <button type="button" onClick={() => void logout()}>
        Sair
      </button>
      <button
        type="button"
        onClick={() => void login({ email: me.email, password: 'segredo123' })}
      >
        Entrar de novo
      </button>
      <button type="button" onClick={() => void apiFetch('/dados').catch(() => {})}>
        Carregar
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

  it('logout só mostra o login depois de apagar os dados locais', async () => {
    const { router } = renderWithSession('/', { routes: testRoutes });
    server.use(http.post('*/api/v1/auth/logout', () => new HttpResponse(null, { status: 204 })));
    expect(await screen.findByRole('heading', { name: 'Área protegida' })).toBeTruthy();
    const gate = deferred();
    const removeClient = vi.spyOn(appPersister, 'removeClient').mockImplementation(async () => {
      await gate.promise;
    });

    fireEvent.click(screen.getByRole('button', { name: 'Sair' }));

    await waitFor(() => expect(removeClient).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(screen.queryByRole('heading', { name: 'Tela de login' })).toBeNull();
    expect(router.state.location.pathname).toBe('/');

    act(() => gate.resolve());
    expect(await screen.findByRole('heading', { name: 'Tela de login' })).toBeTruthy();
    expect(router.state.location.pathname).toBe('/login');
  });

  it('um login feito durante a abertura não perde o token quando o refresh responde 401', async () => {
    const gate = deferred();
    server.use(
      http.post('*/api/v1/auth/refresh', async () => {
        await gate.promise;
        return HttpResponse.json(
          { error: { code: 'UNAUTHORIZED', message: 'Sessão inválida' } },
          { status: 401 },
        );
      }),
      http.post('*/api/v1/auth/login', () =>
        HttpResponse.json({ accessToken: 'token-do-login', user: me }),
      ),
    );
    const pings: (string | null)[] = [];
    server.use(
      http.get('*/api/v1/ping', ({ request }) => {
        pings.push(request.headers.get('Authorization'));
        return HttpResponse.json({ ok: true });
      }),
    );

    function LoginProbe() {
      const { status, login } = useAuth();
      return (
        <>
          <p data-testid="status">{status}</p>
          <button
            type="button"
            onClick={() => void login({ email: me.email, password: 'segredo123' })}
          >
            Entrar agora
          </button>
        </>
      );
    }
    const router = createMemoryRouter(
      [
        {
          element: (
            <AuthProvider>
              <Outlet />
            </AuthProvider>
          ),
          children: [{ path: '/', element: <LoginProbe /> }],
        },
      ],
      { initialEntries: ['/'] },
    );
    render(
      <ThemeProvider>
        <QueryClientProvider client={createQueryClient()}>
          <RouterProvider router={router} />
        </QueryClientProvider>
      </ThemeProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Entrar agora' }));
    await waitFor(() => expect(screen.getByTestId('status').textContent).toBe('authenticated'));
    act(() => gate.resolve());
    await new Promise((resolve) => setTimeout(resolve, 30));

    expect(screen.getByTestId('status').textContent).toBe('authenticated');
    await apiFetch('/ping');
    expect(pings).toEqual(['Bearer token-do-login']);
  });

  describe('abertura com conexão que não responde', () => {
    const hang = () => new Promise<Response>(() => {});
    const renderWithTimeout = (client = createQueryClient()) => {
      const routes: RouteObject[] = [
        {
          element: (
            <AuthProvider startupTimeoutMs={50}>
              <Outlet />
            </AuthProvider>
          ),
          children: testRoutes[0]?.children ?? [],
        },
      ];
      const router = createMemoryRouter(routes, { initialEntries: ['/'] });
      render(
        <ThemeProvider>
          <QueryClientProvider client={client}>
            <RouterProvider router={router} />
          </QueryClientProvider>
        </ThemeProvider>,
      );
      return router;
    };

    it('refresh sem resposta e ["me"] no cache: abre em modo só leitura', async () => {
      server.use(http.post('*/api/v1/auth/refresh', hang));
      const client = createQueryClient();
      client.setQueryData(queryKeys.me(), me);
      renderWithTimeout(client);
      expect(await screen.findByRole('heading', { name: 'Área protegida' })).toBeTruthy();
      expect(screen.getByTestId('status').textContent).toBe('authenticated');
      client.clear();
    });

    it('/me sem resposta e sem cache: vai para o login', async () => {
      server.use(
        http.post('*/api/v1/auth/refresh', () => HttpResponse.json({ accessToken: 'token' })),
        http.get('*/api/v1/me', hang),
      );
      const router = renderWithTimeout();
      expect(await screen.findByRole('heading', { name: 'Tela de login' })).toBeTruthy();
      expect(router.state.location.pathname).toBe('/login');
    });
  });

  it('se apagar os dados locais falhar, o logout ainda leva ao login', async () => {
    const { router } = renderWithSession('/', { routes: testRoutes });
    server.use(http.post('*/api/v1/auth/logout', () => new HttpResponse(null, { status: 204 })));
    expect(await screen.findByRole('heading', { name: 'Área protegida' })).toBeTruthy();
    vi.spyOn(appPersister, 'removeClient').mockRejectedValue(new Error('IndexedDB indisponível'));

    fireEvent.click(screen.getByRole('button', { name: 'Sair' }));

    expect(await screen.findByRole('heading', { name: 'Tela de login' })).toBeTruthy();
    expect(router.state.location.pathname).toBe('/login');
  });

  it('um refresh descartado por um login concorrente não encerra a sessão nova', async () => {
    renderWithSession('/', { routes: testRoutes });
    expect(await screen.findByRole('heading', { name: 'Área protegida' })).toBeTruthy();

    const gate = deferred();
    let refreshes = 0;
    const seen: (string | null)[] = [];
    server.use(
      http.get('*/api/v1/dados', ({ request }) => {
        const auth = request.headers.get('Authorization');
        seen.push(auth);
        return auth === 'Bearer token-do-login'
          ? HttpResponse.json({ ok: true })
          : HttpResponse.json(
              { error: { code: 'UNAUTHORIZED', message: 'Sessão inválida' } },
              { status: 401 },
            );
      }),
      http.post('*/api/v1/auth/refresh', async () => {
        refreshes++;
        await gate.promise;
        return HttpResponse.json({ accessToken: 'token-do-refresh' });
      }),
      http.post('*/api/v1/auth/login', () =>
        HttpResponse.json({ accessToken: 'token-do-login', user: me }),
      ),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Carregar' }));
    await waitFor(() => expect(refreshes).toBe(1));
    fireEvent.click(screen.getByRole('button', { name: 'Entrar de novo' }));
    await waitFor(() => expect(localStorage.getItem('vega:last-user')).toBe(me.id));
    act(() => gate.resolve());
    await new Promise((resolve) => setTimeout(resolve, 30));

    expect(screen.getByTestId('status').textContent).toBe('authenticated');
    expect(screen.getByRole('heading', { name: 'Área protegida' })).toBeTruthy();
    seen.length = 0;
    await apiFetch('/dados');
    expect(seen).toEqual(['Bearer token-do-login']);
  });

  describe('armazenamento persistente', () => {
    const loginHandler = () =>
      server.use(
        http.post('*/api/v1/auth/login', () =>
          HttpResponse.json({ accessToken: 'token-do-login', user: me }),
        ),
      );

    afterEach(() => {
      Reflect.deleteProperty(navigator, 'storage');
    });

    it('pede navigator.storage.persist() uma vez depois de um login bem-sucedido', async () => {
      const persist = vi.fn(() => Promise.resolve(true));
      Object.defineProperty(navigator, 'storage', { value: { persist }, configurable: true });
      renderWithSession('/', { routes: testRoutes });
      loginHandler();
      expect(await screen.findByRole('heading', { name: 'Área protegida' })).toBeTruthy();
      // A abertura com sessão (refresh) não é um login explícito.
      expect(persist).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole('button', { name: 'Entrar de novo' }));
      await waitFor(() => expect(persist).toHaveBeenCalledTimes(1));
    });

    it('o login segue quando persist() falha ou não existe', async () => {
      const persist = vi.fn(() => Promise.reject(new Error('negado')));
      Object.defineProperty(navigator, 'storage', { value: { persist }, configurable: true });
      renderWithSession('/', { routes: testRoutes });
      loginHandler();
      expect(await screen.findByRole('heading', { name: 'Área protegida' })).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Entrar de novo' }));
      await waitFor(() => expect(persist).toHaveBeenCalledTimes(1));
      expect(screen.getByTestId('status').textContent).toBe('authenticated');

      Object.defineProperty(navigator, 'storage', { value: undefined, configurable: true });
      fireEvent.click(screen.getByRole('button', { name: 'Entrar de novo' }));
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(screen.getByTestId('status').textContent).toBe('authenticated');
    });
  });
});
