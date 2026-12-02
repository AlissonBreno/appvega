import { fireEvent, waitFor, within } from '@testing-library/react';
import { todayLocal } from '@vega/domain';
import { describe, expect, it } from 'vitest';
import { section, serveProfile } from '~/test/profile';
import { renderWithSession } from '~/test/render-with-session';

describe('Peso', () => {
  it('a data começa em hoje e "72,4" envia {weightKg: 72.4}', async () => {
    const calls = serveProfile();
    renderWithSession('/perfil/dados');
    const peso = await section('Peso');

    expect((within(peso).getByLabelText('Data') as HTMLInputElement).value).toBe(todayLocal());
    fireEvent.change(within(peso).getByLabelText('Peso (kg)'), { target: { value: '72,4' } });
    fireEvent.click(within(peso).getByRole('button', { name: 'Salvar peso' }));

    await waitFor(() => expect(calls.weights).toHaveLength(1));
    expect(calls.weights[0]).toEqual({ date: todayLocal(), body: { weightKg: 72.4 } });
    expect(await within(peso).findByText('Peso salvo.')).toBeTruthy();
  });

  it('peso fora dos limites do domain mostra o erro no campo e não envia', async () => {
    const calls = serveProfile();
    renderWithSession('/perfil/dados');
    const peso = await section('Peso');

    const input = within(peso).getByLabelText('Peso (kg)');
    fireEvent.change(input, { target: { value: '20' } });
    fireEvent.click(within(peso).getByRole('button', { name: 'Salvar peso' }));

    await waitFor(() => expect(input.getAttribute('aria-invalid')).toBe('true'));
    const errorId = input.getAttribute('aria-describedby') ?? '';
    expect(document.getElementById(errorId)?.textContent).toBe(
      'Informe um peso acima de 20 kg e até 400 kg',
    );
    expect(calls.weights).toHaveLength(0);
  });
});
