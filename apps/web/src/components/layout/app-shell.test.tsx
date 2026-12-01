import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it } from 'vitest';
import { routes } from '~/router';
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
  });

  it('marca o link ativo com aria-current', () => {
    renderShell('/perfil');
    expect(screen.getByRole('link', { name: 'Perfil' }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('link', { name: 'Início' }).getAttribute('aria-current')).toBeNull();
  });
});

describe('indicação do item ativo sem depender só de cor', () => {
  it.each([375, 1280])('em %i px o link ativo tem negrito e barra indicadora', (width) => {
    setViewportWidth(width);
    renderShell('/perfil');
    const active = screen.getByRole('link', { name: 'Perfil' });
    expect(active.className).toContain('font-semibold');
    expect(active.querySelector('[data-active-indicator]')).not.toBeNull();
    const idle = screen.getByRole('link', { name: 'Início' });
    expect(idle.querySelector('[data-active-indicator]')).toBeNull();
  });
});

describe('roteador', () => {
  it('em /refeicao/:id/buscar o Início continua atrás do fluxo', async () => {
    const router = createMemoryRouter(routes, { initialEntries: ['/refeicao/almoco/buscar'] });
    render(<RouterProvider router={router} />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Buscar alimento' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1, name: 'Início' })).toBeTruthy();
  });

  it('em / só o Início', async () => {
    const router = createMemoryRouter(routes, { initialEntries: ['/'] });
    render(<RouterProvider router={router} />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Início' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Buscar alimento' })).toBeNull();
  });

  it('em /perfil carrega a rota sob demanda', async () => {
    const router = createMemoryRouter(routes, { initialEntries: ['/perfil'] });
    render(<RouterProvider router={router} />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Perfil' })).toBeTruthy();
    expect(screen.getByRole('navigation', { name: 'Barra de abas' })).toBeTruthy();
  });

  it('carrega o login e as rotas filhas do fluxo de refeição', async () => {
    const login = createMemoryRouter(routes, { initialEntries: ['/login'] });
    const { unmount } = render(<RouterProvider router={login} />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Entrar' })).toBeTruthy();
    unmount();
    const flow = createMemoryRouter(routes, { initialEntries: ['/refeicao/almoco/buscar'] });
    render(<RouterProvider router={flow} />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Buscar alimento' })).toBeTruthy();
  });
});
