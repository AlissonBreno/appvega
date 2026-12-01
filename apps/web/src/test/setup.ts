import 'fake-indexeddb/auto';
import { cleanup, configure } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, beforeEach } from 'vitest';
import { server } from './server';

// As rotas são `lazy`: a primeira visita a uma tela transforma os módulos dela sob demanda, o que
// passa de 1 s com a máquina ocupada (pnpm test roda os pacotes em paralelo).
configure({ asyncUtilTimeout: 3000 });

/** Largura simulada da janela; `matchMedia` avalia `min-width`/`max-width` contra ela. */
let viewportWidth = 390;
/** Esquema de cor simulado do sistema (`prefers-color-scheme`). */
let systemDark = false;

type Listener = (event: MediaQueryListEvent) => void;
const queries = new Set<{ media: string; listeners: Set<Listener>; mql: MediaQueryList }>();

function evaluate(media: string): boolean {
  return media.split(',').some((part) =>
    part
      .split(/\band\b/)
      .map((clause) => clause.trim())
      .filter(Boolean)
      .every((clause) => {
        const feature = /\(\s*([a-z-]+)\s*:\s*([^)]+?)\s*\)/.exec(clause);
        if (!feature) return clause === 'all' || clause === 'screen';
        const [, name, raw] = feature;
        const px = Number.parseFloat(raw ?? '');
        switch (name) {
          case 'min-width':
            return viewportWidth >= px;
          case 'max-width':
            return viewportWidth <= px;
          case 'prefers-color-scheme':
            return (raw === 'dark') === systemDark;
          default:
            return false;
        }
      }),
  );
}

function notify(): void {
  for (const query of queries) {
    const matches = evaluate(query.media);
    if (matches === query.mql.matches) continue;
    Object.defineProperty(query.mql, 'matches', { value: matches, configurable: true });
    const event = { matches, media: query.media } as MediaQueryListEvent;
    for (const listener of query.listeners) listener(event);
    query.mql.onchange?.call(query.mql, event);
  }
}

/** Muda a largura simulada e avisa os `MediaQueryList` cujo resultado mudou. */
export function setViewportWidth(width: number): void {
  viewportWidth = width;
  notify();
}

/** Muda o tema do sistema simulado e avisa os `MediaQueryList` cujo resultado mudou. */
export function setSystemDark(dark: boolean): void {
  systemDark = dark;
  notify();
}

Object.defineProperty(window, 'matchMedia', {
  configurable: true,
  writable: true,
  value: (media: string): MediaQueryList => {
    const listeners = new Set<Listener>();
    const mql = {
      media,
      matches: evaluate(media),
      onchange: null,
      addEventListener: (_type: string, listener: Listener) => listeners.add(listener),
      removeEventListener: (_type: string, listener: Listener) => listeners.delete(listener),
      addListener: (listener: Listener) => listeners.add(listener),
      removeListener: (listener: Listener) => listeners.delete(listener),
      dispatchEvent: () => true,
    } as unknown as MediaQueryList;
    queries.add({ media, listeners, mql });
    return mql;
  },
});

beforeEach(() => {
  viewportWidth = 390;
  systemDark = false;
  queries.clear();
  localStorage.clear();
  document.documentElement.className = '';
});

afterEach(() => {
  cleanup();
  server.resetHandlers();
});

// Requisição sem handler falha o teste: nenhum teste depende de rede real.
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterAll(() => server.close());
