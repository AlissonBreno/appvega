import { fireEvent, waitFor, within } from '@testing-library/react';
import { HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { section, serveProfile } from '~/test/profile';
import { renderWithSession } from '~/test/render-with-session';

describe('Tema', () => {
  it('escolher "Escuro" aplica na hora e envia PATCH /me {theme}', async () => {
    const calls = serveProfile();
    renderWithSession('/perfil');
    const tema = await section('Tema');

    fireEvent.click(within(tema).getByRole('switch', { name: 'Modo Escuro' }));

    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(localStorage.getItem('vega:theme')).toBe('dark');
    await waitFor(() => expect(calls.patches).toEqual([{ theme: 'dark' }]));
  });

  it('se o PATCH falha, volta ao tema anterior e mostra o erro', async () => {
    const calls = serveProfile({
      patch: () =>
        HttpResponse.json({ error: { code: 'INTERNAL', message: 'Erro' } }, { status: 500 }),
    });
    renderWithSession('/perfil');
    const tema = await section('Tema');
    const mode = within(tema).getByRole('switch', { name: 'Modo Escuro' }) as HTMLInputElement;
    expect(mode.checked).toBe(false);

    fireEvent.click(mode);

    expect(await within(tema).findByRole('alert')).toBeTruthy();
    expect(calls.patches).toHaveLength(1);
    expect(localStorage.getItem('vega:theme')).toBe('system');
    expect(mode.checked).toBe(false);
  });
});
