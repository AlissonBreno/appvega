import { act, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { setSystemDark } from '../test/setup';
import { ThemeProvider } from './theme-provider';
import { useTheme } from './use-theme';

function Probe() {
  const { theme, setTheme } = useTheme();
  return (
    <>
      <span data-testid="theme">{theme}</span>
      <button type="button" onClick={() => setTheme('light')}>
        claro
      </button>
    </>
  );
}

const isDark = () => document.documentElement.classList.contains('dark');

describe('ThemeProvider', () => {
  it("com 'dark' aplica a classe dark", () => {
    render(
      <ThemeProvider defaultTheme="dark">
        <Probe />
      </ThemeProvider>,
    );
    expect(isDark()).toBe(true);
    expect(screen.getByTestId('theme').textContent).toBe('dark');
  });

  it("com 'system' e o sistema em escuro aplica a classe dark", () => {
    setSystemDark(true);
    render(
      <ThemeProvider defaultTheme="system">
        <Probe />
      </ThemeProvider>,
    );
    expect(isDark()).toBe(true);
  });

  it("com 'system' acompanha a mudança do sistema", () => {
    render(
      <ThemeProvider defaultTheme="system">
        <Probe />
      </ThemeProvider>,
    );
    expect(isDark()).toBe(false);
    act(() => setSystemDark(true));
    expect(isDark()).toBe(true);
  });

  it("lê e grava em localStorage('vega:theme')", () => {
    localStorage.setItem('vega:theme', 'dark');
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    );
    expect(isDark()).toBe(true);
    act(() => screen.getByRole('button', { name: 'claro' }).click());
    expect(isDark()).toBe(false);
    expect(localStorage.getItem('vega:theme')).toBe('light');
  });
});
