import { fireEvent, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { Outlet, type RouteObject } from 'react-router';
import { describe, expect, it } from 'vitest';
import { AuthProvider } from '~/auth/auth-provider';
import { RequireAuth } from '~/auth/require-auth';
import { LAST_USER_KEY } from '~/query/clear-local-data';
import { me } from '~/test/fixtures';
import { deferred } from '~/test/query';
import { renderWithSession } from '~/test/render-with-session';
import { server } from '~/test/server';
import { Component as LoginPage } from './login-page';

const routes: RouteObject[] = [
  {
    element: (
      <AuthProvider>
        <Outlet />
      </AuthProvider>
    ),
    children: [
      { path: 'login', element: <LoginPage /> },
      { element: <RequireAuth />, children: [{ path: '/', element: <h1>Início</h1> }] },
    ],
  },
];

/** Abre o /login sem sessão e conta as chamadas ao refresh (a abertura já faz uma). */
async function openLogin() {
  let refreshes = 0;
  const rendered = renderWithSession('/login', { me: null, routes });
  server.use(
    http.post('*/api/v1/auth/refresh', () => {
      refreshes++;
      return HttpResponse.json(
        { error: { code: 'UNAUTHORIZED', message: 'Sessão inválida' } },
        { status: 401 },
      );
    }),
  );
  await screen.findByRole('heading', { level: 1, name: 'Entrar' });
  return { ...rendered, refreshes: () => refreshes };
}

function fillAndSubmit(email = 'ana@exemplo.com', password = 'segredo123') {
  fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: email } });
  fireEvent.change(screen.getByLabelText('Senha'), { target: { value: password } });
  fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));
}

const loginReturning = (response: () => Response | Promise<Response>) =>
  server.use(http.post('*/api/v1/auth/login', response));

describe('Login', () => {
  it('tem landmark main e campos com rótulo visível', async () => {
    await openLogin();
    expect(screen.getByRole('main')).toBeTruthy();
    const email = screen.getByLabelText('E-mail');
    expect(email.getAttribute('type')).toBe('email');
    expect(email.getAttribute('autocomplete')).toBe('username');
    const password = screen.getByLabelText('Senha');
    expect(password.getAttribute('type')).toBe('password');
    expect(password.getAttribute('autocomplete')).toBe('current-password');
  });

  it('um 401 no /auth/login não dispara refresh e mostra "E-mail ou senha incorretos"', async () => {
    const { refreshes } = await openLogin();
    const before = refreshes();
    loginReturning(() =>
      HttpResponse.json(
        { error: { code: 'UNAUTHORIZED', message: 'E-mail ou senha incorretos' } },
        { status: 401 },
      ),
    );

    fillAndSubmit();

    expect((await screen.findByRole('alert')).textContent).toBe('E-mail ou senha incorretos');
    expect(refreshes()).toBe(before);
  });

  it('um 429 mostra a mensagem de bloqueio em pt-BR', async () => {
    await openLogin();
    loginReturning(() =>
      HttpResponse.json(
        { error: { code: 'TOO_MANY_REQUESTS', message: 'Too many' } },
        { status: 429 },
      ),
    );

    fillAndSubmit();

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Muitas tentativas. Tente de novo em alguns minutos.',
    );
  });

  it('o botão fica desabilitado enquanto a requisição está pendente', async () => {
    const { router } = await openLogin();
    const gate = deferred();
    loginReturning(async () => {
      await gate.promise;
      return HttpResponse.json({ accessToken: 'token', user: me });
    });

    fillAndSubmit();

    await waitFor(() =>
      expect((screen.getByRole('button', { name: 'Entrar' }) as HTMLButtonElement).disabled).toBe(
        true,
      ),
    );
    gate.resolve();
    expect(await screen.findByRole('heading', { level: 1, name: 'Início' })).toBeTruthy();
    expect(router.state.location.pathname).toBe('/');
  });

  it("me.theme = 'dark' aplica a classe dark depois do login e lembra o usuário", async () => {
    await openLogin();
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    loginReturning(() => HttpResponse.json({ accessToken: 'token', user: { ...me, theme: 'dark' } }));

    fillAndSubmit();

    expect(await screen.findByRole('heading', { level: 1, name: 'Início' })).toBeTruthy();
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(localStorage.getItem('vega:theme')).toBe('dark');
    expect(localStorage.getItem(LAST_USER_KEY)).toBe(me.id);
  });

  it('valida os campos antes de enviar', async () => {
    await openLogin();
    let logins = 0;
    loginReturning(() => {
      logins++;
      return HttpResponse.json({ accessToken: 'token', user: me });
    });

    fillAndSubmit('nao-e-email', '');

    expect(await screen.findByText('Informe um e-mail válido.')).toBeTruthy();
    expect(screen.getByText('Informe a senha.')).toBeTruthy();
    expect(logins).toBe(0);
  });
});
