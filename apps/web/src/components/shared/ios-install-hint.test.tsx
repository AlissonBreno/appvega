import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { IOS_HINT_DISMISSED_KEY, IosInstallHint } from './ios-install-hint';

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const IPAD_OS =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15';
const ANDROID =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

/** Simula o aparelho: user agent, toque e `navigator.standalone` (só existe no Safari do iOS). */
function device({
  userAgent,
  maxTouchPoints = 0,
  standalone,
}: {
  userAgent: string;
  maxTouchPoints?: number;
  standalone?: boolean;
}) {
  Object.defineProperty(navigator, 'userAgent', { value: userAgent, configurable: true });
  Object.defineProperty(navigator, 'maxTouchPoints', { value: maxTouchPoints, configurable: true });
  Object.defineProperty(navigator, 'standalone', { value: standalone, configurable: true });
}

const hint = () => screen.queryByRole('region', { name: 'Instalar o VEGA' });

afterEach(() => {
  // Volta às propriedades do protótipo (as do jsdom).
  for (const key of ['userAgent', 'maxTouchPoints', 'standalone']) {
    Reflect.deleteProperty(navigator, key);
  }
});

describe('IosInstallHint', () => {
  it('aparece no iPhone fora do modo standalone, explicando Compartilhar → Adicionar à Tela de Início', () => {
    device({ userAgent: IPHONE, maxTouchPoints: 5, standalone: false });
    render(<IosInstallHint />);
    const region = hint();
    expect(region).toBeTruthy();
    expect(region?.textContent).toMatch(/Compartilhar/);
    expect(region?.textContent).toMatch(/Adicionar à Tela de Início/);
  });

  it('aparece no iPadOS (Macintosh com toque)', () => {
    device({ userAgent: IPAD_OS, maxTouchPoints: 5, standalone: false });
    render(<IosInstallHint />);
    expect(hint()).toBeTruthy();
  });

  it('não aparece num Mac de verdade (Macintosh sem toque)', () => {
    device({ userAgent: IPAD_OS, maxTouchPoints: 0 });
    render(<IosInstallHint />);
    expect(hint()).toBeNull();
  });

  it('não aparece no Android', () => {
    device({ userAgent: ANDROID, maxTouchPoints: 5 });
    render(<IosInstallHint />);
    expect(hint()).toBeNull();
  });

  it('não aparece no Android nem depois de dispensada', () => {
    localStorage.setItem(IOS_HINT_DISMISSED_KEY, '1');
    device({ userAgent: ANDROID, maxTouchPoints: 5 });
    render(<IosInstallHint />);
    expect(hint()).toBeNull();
  });

  it('não aparece no iPhone já instalado (navigator.standalone)', () => {
    device({ userAgent: IPHONE, maxTouchPoints: 5, standalone: true });
    render(<IosInstallHint />);
    expect(hint()).toBeNull();
  });

  it('não aparece no modo standalone pelo display-mode', () => {
    device({ userAgent: IPHONE, maxTouchPoints: 5, standalone: false });
    const original = window.matchMedia;
    vi.spyOn(window, 'matchMedia').mockImplementation((media: string) => {
      const mql = original(media);
      return media.includes('display-mode: standalone')
        ? ({ ...mql, matches: true } as MediaQueryList)
        : mql;
    });
    render(<IosInstallHint />);
    expect(hint()).toBeNull();
  });

  it('fechar some com a dica e grava vega:ios-hint-dismissed; não volta na próxima visita', () => {
    device({ userAgent: IPHONE, maxTouchPoints: 5, standalone: false });
    const { unmount } = render(<IosInstallHint />);
    fireEvent.click(screen.getByRole('button', { name: 'Fechar dica' }));
    expect(hint()).toBeNull();
    expect(localStorage.getItem(IOS_HINT_DISMISSED_KEY)).not.toBeNull();
    unmount();

    render(<IosInstallHint />);
    expect(hint()).toBeNull();
  });

  it('com o localStorage bloqueado, aparece e fecha sem quebrar', () => {
    device({ userAgent: IPHONE, maxTouchPoints: 5, standalone: false });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('bloqueado');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('bloqueado');
    });
    render(<IosInstallHint />);
    expect(hint()).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Fechar dica' }));
    expect(hint()).toBeNull();
  });
});
