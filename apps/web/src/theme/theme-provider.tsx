import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { THEME_STORAGE_KEY, THEMES, ThemeContext, type Theme } from './theme-context';

const DARK_QUERY = '(prefers-color-scheme: dark)';

function readStoredTheme(): Theme | null {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    return THEMES.includes(stored as Theme) ? (stored as Theme) : null;
  } catch {
    return null;
  }
}

function subscribeSystemDark(onChange: () => void): () => void {
  const mql = window.matchMedia(DARK_QUERY);
  mql.addEventListener('change', onChange);
  return () => mql.removeEventListener('change', onChange);
}

const getSystemDark = () => window.matchMedia(DARK_QUERY).matches;

type ThemeProviderProps = {
  children: ReactNode;
  /** Usado quando não há tema salvo em `localStorage`. */
  defaultTheme?: Theme;
};

/**
 * Aplica a classe `dark` no `<html>` conforme o tema escolhido ('system' segue o sistema)
 * e grava a escolha em `localStorage('vega:theme')`.
 * O `public/theme-init.js` faz o mesmo antes do React montar, para não piscar.
 */
export function ThemeProvider({ children, defaultTheme = 'system' }: ThemeProviderProps) {
  const [theme, setThemeState] = useState<Theme>(() => readStoredTheme() ?? defaultTheme);
  const systemDark = useSyncExternalStore(subscribeSystemDark, getSystemDark, () => false);
  const dark = theme === 'dark' || (theme === 'system' && systemDark);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
  }, [dark]);

  const setTheme = (next: Theme) => {
    setThemeState(next);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Sem storage (modo privado): o tema vale só nesta sessão.
    }
  };

  return <ThemeContext value={{ theme, setTheme }}>{children}</ThemeContext>;
}
