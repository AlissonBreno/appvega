import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { todayLocal } from '@vega/domain';
import { describe, expect, it } from 'vitest';
import { me } from '~/test/fixtures';
import { section, serveProfile } from '~/test/profile';
import { renderWithSession } from '~/test/render-with-session';

const type = (scope: HTMLElement, label: string, value: string) =>
  fireEvent.change(within(scope).getByLabelText(label), { target: { value } });

function fill(scope: HTMLElement, values: { kcal: string; carb: string; protein: string; fat: string }) {
  type(scope, 'Calorias', values.kcal);
  type(scope, 'Carboidratos', values.carb);
  type(scope, 'Proteínas', values.protein);
  type(scope, 'Gordura', values.fat);
}

describe('Metas', () => {
  it('kcal 2200 com 250/100/67 mostra "2.003 kcal pelos macros" e o aviso de 5%', async () => {
    serveProfile();
    renderWithSession('/perfil');
    const metas = await section('Metas Diárias');
    await waitFor(() =>
      expect((within(metas).getByLabelText('Calorias') as HTMLInputElement).value).toBe('2000'),
    );

    fill(metas, { kcal: '2200', carb: '250', protein: '100', fat: '67' });

    expect(await within(metas).findByText('(1000kcal)')).toBeTruthy();
    expect(within(metas).getByText('(400kcal)')).toBeTruthy();
    expect(within(metas).getByText('(603kcal)')).toBeTruthy();
    const warning = within(metas).getByText(/diferem mais de 5%/);
    expect(warning.closest('[role="status"]')).toBeTruthy();
  });

  it('o POST envia a kcal digitada (2200) e effectiveFrom = todayLocal()', async () => {
    const calls = serveProfile();
    renderWithSession('/perfil');
    const metas = await section('Metas Diárias');
    await waitFor(() =>
      expect((within(metas).getByLabelText('Calorias') as HTMLInputElement).value).toBe('2000'),
    );

    fill(metas, { kcal: '2200', carb: '250', protein: '100', fat: '67' });
    fireEvent.click(within(metas).getByRole('button', { name: 'Salvar alterações' }));

    await waitFor(() => expect(calls.goals).toHaveLength(1));
    expect(calls.goals[0]).toEqual({
      effectiveFrom: todayLocal(),
      kcal: 2200,
      carbG: 250,
      proteinG: 100,
      fatG: 67,
    });
    expect(await within(metas).findByText('Metas salvas.')).toBeTruthy();
    // A recarga das metas (agora em vigor desde hoje) não apaga a confirmação nem os valores.
    expect(await within(metas).findByText(/Em vigor desde/)).toBeTruthy();
    await waitFor(() =>
      expect(within(metas).getByText(/Em vigor desde/).textContent).not.toContain('01/11/2026'),
    );
    expect(within(metas).getByText('Metas salvas.')).toBeTruthy();
    expect((within(metas).getByLabelText('Calorias') as HTMLInputElement).value).toBe('2200');
  });

  it('mostra a proteína em g/kg pelo peso mais recente', async () => {
    const withWeight = { ...me, latestWeight: { date: '2026-11-29', weightKg: 80 } };
    serveProfile({ me: withWeight });
    renderWithSession('/perfil', { me: withWeight });
    const metas = await section('Metas Diárias');
    expect(await within(metas).findByText('1.3 g/kg')).toBeTruthy();
    expect(within(metas).getByText('(400kcal)')).toBeTruthy();
  });

  it('sem peso registrado, não mostra a proteína em g/kg', async () => {
    serveProfile();
    renderWithSession('/perfil');
    const metas = await section('Metas Diárias');
    await within(metas).findByText('(1000kcal)');
    expect(within(metas).queryByText(/g\/kg/)).toBeNull();
  });

  it('kcal com casas decimais é recusada e não envia', async () => {
    const calls = serveProfile();
    renderWithSession('/perfil');
    const metas = await section('Metas Diárias');
    await waitFor(() =>
      expect((within(metas).getByLabelText('Calorias') as HTMLInputElement).value).toBe('2000'),
    );
    type(metas, 'Calorias', '2200,5');

    const input = within(metas).getByLabelText('Calorias');
    await waitFor(() => expect(input.getAttribute('aria-invalid')).toBe('true'));
    const errorId = input.getAttribute('aria-describedby') ?? '';
    expect(document.getElementById(errorId)?.textContent).toBe('Use um número inteiro');
    expect(calls.goals).toHaveLength(0);
    expect(screen.queryByText('Metas salvas.')).toBeNull();
  });
});
