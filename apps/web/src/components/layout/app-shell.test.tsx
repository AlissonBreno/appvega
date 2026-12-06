import { http, HttpResponse } from 'msw';
import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it } from 'vitest';
import { day } from '~/test/fixtures';
import { renderWithSession } from '~/test/render-with-session';
import { server } from '~/test/server';
import { setViewportWidth } from '~/test/setup';
import { AppShell } from './app-shell';

function renderShell(path = '/') {
  const router = createMemoryRouter(
    [{ path: '*', element: <AppShell>conteúdo</AppShell> }],
    { initialEntries: [path] },
  );
  return render(<RouterProvider router={router} />);
}

describe('AppShell', () => {
  it('trava o documento para o foco de um campo não deslocar a página', () => {
    renderShell();
    expect(document.documentElement.classList.contains('shell-locked')).toBe(true);
  });

  it('em 375 px renderiza a barra de abas com Início e Perfil', () => {
    setViewportWidth(375);
    renderShell();
    const nav = screen.getByRole('navigation', { name: 'Barra de abas' });
    expect(nav).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Início' }).getAttribute('href')).toBe('/');
    expect(screen.getByRole('link', { name: 'Perfil' }).getAttribute('href')).toBe('/perfil');
    expect(screen.queryByRole('navigation', { name: 'Menu lateral' })).toBeNull();
  });

  it('em 1280 px renderiza o menu lateral', () => {
    setViewportWidth(1280);
    renderShell();
    expect(screen.getByRole('navigation', { name: 'Menu lateral' })).toBeTruthy();
    expect(screen.queryByRole('navigation', { name: 'Barra de abas' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Início' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Perfil' })).toBeTruthy();
    expect(screen.getByText('Olá,')).toBeTruthy();
    expect(screen.getByText('Monitoramento nutricional')).toBeTruthy();
    expect(screen.getByText(`v${__APP_VERSION__}`)).toBeTruthy();
  });

  it('em 1280 px a sidebar mostra o nome da sessão', async () => {
    setViewportWidth(1280);
    renderWithSession('/');
    expect(await screen.findByText('Ana')).toBeTruthy();
  });

  it('marca o link ativo com aria-current', () => {
    renderShell('/perfil');
    expect(screen.getByRole('link', { name: 'Perfil' }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('link', { name: 'Início' }).getAttribute('aria-current')).toBeNull();
  });
});

describe('indicação do item ativo sem depender só de cor', () => {
  it.each([375, 1280])('em %i px a navegação marca o item ativo com um indicador', (width) => {
    setViewportWidth(width);
    renderShell('/perfil');
    const nav = screen.getByRole('navigation', {
      name: width >= 1024 ? 'Menu lateral' : 'Barra de abas',
    });
    expect(nav.querySelector('[data-active-indicator]')).not.toBeNull();
    expect(screen.getByRole('link', { name: 'Perfil' }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('link', { name: 'Início' }).getAttribute('aria-current')).toBeNull();
  });
});

/** A Home busca o dia (e os vizinhos): qualquer data responde com o dia de exemplo. */
const serveAnyDay = () =>
  server.use(
    http.get('*/api/v1/days/marks', () => HttpResponse.json([])),
    http.get('*/api/v1/days/:date', ({ params }) =>
      HttpResponse.json({ ...day, date: String(params.date) }),
    ),
  );

describe('roteador', () => {
  it('em /refeicao/:id/buscar o Início continua atrás do fluxo', async () => {
    serveAnyDay();
    renderWithSession('/refeicao/almoco/buscar');
    expect(await screen.findByRole('heading', { level: 2, name: 'Adicionar alimento' })).toBeTruthy();
    expect(screen.getByRole('navigation', { name: 'Semana' })).toBeTruthy();
    // No celular o fluxo cobre a tela: a barra de abas some enquanto ele está aberto.
    expect(screen.queryByRole('navigation', { name: 'Barra de abas' })).toBeNull();
  });

  it('em / só o Início', async () => {
    serveAnyDay();
    renderWithSession('/');
    expect(await screen.findByRole('navigation', { name: 'Semana' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Adicionar alimento' })).toBeNull();
  });

  it('em /perfil carrega a rota sob demanda', async () => {
    renderWithSession('/perfil');
    expect(await screen.findByRole('heading', { level: 1, name: 'Perfil & metas' })).toBeTruthy();
    expect(screen.getByText('Configure suas metas nutricionais')).toBeTruthy();
    expect(screen.getByRole('navigation', { name: 'Barra de abas' })).toBeTruthy();
  });

  it('sem sessão, /perfil redireciona para o login', async () => {
    const { router } = renderWithSession('/perfil', { me: null });
    expect(await screen.findByRole('heading', { level: 1, name: 'Entrar' })).toBeTruthy();
    expect(router.state.location.pathname).toBe('/login');
  });

  it('carrega o login e as rotas filhas do fluxo de refeição', async () => {
    const { unmount } = renderWithSession('/login', { me: null });
    expect(await screen.findByRole('heading', { level: 1, name: 'Entrar' })).toBeTruthy();
    unmount();
    serveAnyDay();
    renderWithSession('/refeicao/almoco/buscar');
    expect(await screen.findByRole('heading', { level: 2, name: 'Adicionar alimento' })).toBeTruthy();
  });
});
