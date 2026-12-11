import { within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { section, serveProfile } from '~/test/profile';
import { renderWithSession } from '~/test/render-with-session';

describe('Sobre', () => {
  it('mostra a versão do web e a fonte da TACO', async () => {
    serveProfile();
    renderWithSession('/perfil');
    const sobre = await section('VEGA · Nutrição fácil');
    // A versão vem do package.json do web (1.1.0), injetada como __APP_VERSION__.
    expect(within(sobre).getByText('v1.1.0')).toBeTruthy();
    expect(
      within(sobre).getByText('Auxilia o monitoramento nutricional e não substitui acompanhamento clínico.'),
    ).toBeTruthy();
    expect(within(sobre).getByText('Fonte: TACO (NEPA/UNICAMP)')).toBeTruthy();
  });
});
