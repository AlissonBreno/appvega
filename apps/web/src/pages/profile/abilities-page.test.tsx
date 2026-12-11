import { fireEvent, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { serveProfile } from '~/test/profile';
import { renderWithSession } from '~/test/render-with-session';
import { server } from '~/test/server';

const resetsIn = (hours: number) => new Date(Date.now() + hours * 60 * 60 * 1000).toISOString();

const quota = (used: number, resetsAt = resetsIn(12)) => ({ used, limit: 10, resetsAt });

const serveQuota = (body: ReturnType<typeof quota>) => {
  serveProfile();
  server.use(http.get('*/api/v1/foods/nutrient-lookup-quota', () => HttpResponse.json(body)));
};

describe('Habilidades', () => {
  it('mostra Preencher nutrientes com a legenda da cota', async () => {
    serveQuota(quota(3));
    renderWithSession('/perfil/habilidades');

    expect(await screen.findByRole('heading', { name: 'Habilidades' })).toBeTruthy();
    expect(await screen.findByText('Preencher nutrientes')).toBeTruthy();
    expect(screen.getByText('3 de 10')).toBeTruthy();
    expect(screen.queryByRole('link', { name: /Preencher nutrientes/ })).toBeNull();
  });

  it('no limite a legenda inclui as horas até o dia seguinte', async () => {
    serveQuota(quota(10, resetsIn(12)));
    renderWithSession('/perfil/habilidades');

    expect(await screen.findByText('10 de 10 (em 12 h)')).toBeTruthy();
  });

  it('falha do GET mostra o erro e Tentar de novo', async () => {
    let failed = true;
    serveProfile();
    server.use(
      http.get('*/api/v1/foods/nutrient-lookup-quota', () => {
        if (failed) {
          return HttpResponse.json({ error: { code: 'INTERNAL', message: 'falhou' } }, { status: 500 });
        }
        return HttpResponse.json(quota(3));
      }),
    );
    renderWithSession('/perfil/habilidades');

    const alert = await screen.findByRole('alert', {}, { timeout: 6000 });
    expect(alert.textContent).toContain('Não foi possível carregar as habilidades.');
    failed = false;
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));

    expect(await screen.findByText('3 de 10')).toBeTruthy();
  }, 10_000);
});
