import { act, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { OfflineBanner } from '~/components/shared/offline-banner';
import { RootLayout } from '~/components/layout/root-layout';

const TEXT = 'Você está offline. Dá para consultar, mas não alterar.';

function goOffline() {
  const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  act(() => {
    window.dispatchEvent(new Event('offline'));
  });
  return onLine;
}

describe('useOnline e OfflineBanner', () => {
  it('a faixa aparece quando o navegador fica offline e some ao voltar', () => {
    render(<OfflineBanner />);
    expect(screen.queryByText(TEXT)).toBeNull();

    const onLine = goOffline();
    expect(screen.getByText(TEXT)).toBeTruthy();

    onLine.mockReturnValue(true);
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    expect(screen.queryByText(TEXT)).toBeNull();
  });

  it('o RootLayout mostra a faixa offline', () => {
    const router = createMemoryRouter([
      { Component: RootLayout, children: [{ path: '/', element: <p>Início</p> }] },
    ]);
    render(<RouterProvider router={router} />);
    goOffline();
    expect(screen.getByText(TEXT)).toBeTruthy();
  });
});
