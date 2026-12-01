import { within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { section, serveProfile } from '~/test/profile';
import { renderWithSession } from '~/test/render-with-session';

describe('Sobre', () => {
  it('mostra a versão do web e a fonte da TACO', async () => {
    serveProfile();
    renderWithSession('/perfil');
    const sobre = await section('Sobre');
    // A versão vem do package.json do web (1.0.0), injetada como __APP_VERSION__.
    expect(within(sobre).getByText('App v1.0.0')).toBeTruthy();
    expect(within(sobre).getByText('Fonte: TACO (NEPA/UNICAMP)')).toBeTruthy();
  });
});
