import 'fake-indexeddb/auto';
import { cleanup } from '@testing-library/react';
import type { RouteObject } from 'react-router';
import { afterAll, afterEach, beforeAll, beforeEach } from 'vitest';
import { routes } from '~/router';
import { server } from './server';

/** Os módulos `lazy` de todas as rotas (a importação deles é o que cada `lazy()` faz). */
const lazyModules = (list: RouteObject[]): Promise<unknown>[] =>
  list.flatMap((route) => [
    ...(typeof route.lazy === 'function' ? [route.lazy()] : []),
    ...lazyModules(route.children ?? []),
  ]);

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

// As telas são `lazy`: sem aquecer, a primeira visita a uma delas transforma os módulos sob demanda
// dentro do tempo de espera (1 s) do `findBy*`, e estoura com a máquina ocupada (pnpm test roda os
// pacotes em paralelo). Carregá-las antes dos testes tira esse custo das asserções.
beforeAll(async () => {
  await Promise.all(lazyModules(routes));
});
afterAll(() => server.close());
