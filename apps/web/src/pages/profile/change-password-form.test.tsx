import { fireEvent, waitFor, within } from '@testing-library/react';
import { HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { section, serveProfile } from '~/test/profile';
import { renderWithSession } from '~/test/render-with-session';

const field = (scope: HTMLElement, label: string) =>
  within(scope).getByLabelText(label) as HTMLInputElement;

function fill(scope: HTMLElement, current: string, next: string, confirm: string) {
  fireEvent.change(field(scope, 'Senha atual'), { target: { value: current } });
  fireEvent.change(field(scope, 'Nova senha'), { target: { value: next } });
  fireEvent.change(field(scope, 'Confirmar nova senha'), { target: { value: confirm } });
}

const errorText = (input: HTMLElement) =>
  document.getElementById(input.getAttribute('aria-describedby') ?? '')?.textContent;

describe('Trocar senha', () => {
  it('os campos usam o autocomplete de senha atual e nova', async () => {
    serveProfile();
    renderWithSession('/perfil/senha');
    const senha = await section('Trocar senha');
    expect(field(senha, 'Senha atual').autocomplete).toBe('current-password');
    expect(field(senha, 'Nova senha').autocomplete).toBe('new-password');
    expect(field(senha, 'Confirmar nova senha').autocomplete).toBe('new-password');
    expect(field(senha, 'Nova senha').type).toBe('password');
  });

  it('uma confirmação diferente bloqueia o envio', async () => {
    const calls = serveProfile();
    renderWithSession('/perfil/senha');
    const senha = await section('Trocar senha');

    fill(senha, 'senha-antiga', 'senha-nova-123', 'senha-nova-124');
    fireEvent.click(within(senha).getByRole('button', { name: 'Trocar senha' }));

    const confirm = field(senha, 'Confirmar nova senha');
    await waitFor(() => expect(confirm.getAttribute('aria-invalid')).toBe('true'));
    expect(errorText(confirm)).toBe('As senhas não coincidem');
    expect(calls.passwords).toHaveLength(0);
  });

  it('400 com fields.currentPassword mostra o erro no campo da senha atual', async () => {
    const calls = serveProfile({
      password: () =>
        HttpResponse.json(
          {
            error: {
              code: 'VALIDATION',
              message: 'Senha atual incorreta',
              fields: { currentPassword: 'Senha atual incorreta' },
            },
          },
          { status: 400 },
        ),
    });
    renderWithSession('/perfil/senha');
    const senha = await section('Trocar senha');

    fill(senha, 'senha-errada', 'senha-nova-123', 'senha-nova-123');
    fireEvent.click(within(senha).getByRole('button', { name: 'Trocar senha' }));

    const current = field(senha, 'Senha atual');
    await waitFor(() => expect(current.getAttribute('aria-invalid')).toBe('true'));
    expect(errorText(current)).toBe('Senha atual incorreta');
    expect(calls.passwords).toEqual([
      { currentPassword: 'senha-errada', newPassword: 'senha-nova-123' },
    ]);
    // A tela continua logada e as senhas digitadas não aparecem em texto.
    expect(senha.textContent).not.toContain('senha-nova-123');
  });

  it('sucesso limpa os campos e avisa que as outras sessões foram encerradas', async () => {
    const calls = serveProfile();
    renderWithSession('/perfil/senha');
    const senha = await section('Trocar senha');

    fill(senha, 'senha-antiga', 'senha-nova-123', 'senha-nova-123');
    fireEvent.click(within(senha).getByRole('button', { name: 'Trocar senha' }));

    await waitFor(() => expect(calls.passwords).toHaveLength(1));
    expect(
      await within(senha).findByText('Senha alterada. As outras sessões foram encerradas.'),
    ).toBeTruthy();
    await waitFor(() => expect(field(senha, 'Senha atual').value).toBe(''));
    expect(field(senha, 'Nova senha').value).toBe('');
    expect(field(senha, 'Confirmar nova senha').value).toBe('');
  });
});
