import { createRequire } from 'node:module';
import { defineConfig, mergeConfig } from 'vitest/config';
import viteConfig from './vite.config.ts';

// O ambiente SSR do Vite substitui as condições padrão: repetimos as padrão após '@vega/source',
// que faz o @vega/domain resolver para o código-fonte em vez do dist/.
const conditions = ['@vega/source', 'module', 'browser', 'development|production'];

// Com a condição 'browser', o `msw/node` resolveria os interceptadores de Node como `null`.
// Só eles são apontados para o build de Node; o resto continua resolvendo como no navegador.
const mswRequire = createRequire(createRequire(import.meta.url).resolve('msw/node'));
const MSW_NODE_INTERCEPTORS = ['ClientRequest', 'XMLHttpRequest', 'fetch', 'WebSocket'];
const mswNodeAliases = MSW_NODE_INTERCEPTORS.map((name) => ({
  find: `@mswjs/interceptors/${name}`,
  replacement: mswRequire.resolve(`@mswjs/interceptors/${name}`),
}));

export default defineConfig((env) =>
  mergeConfig(
    viteConfig(env),
    defineConfig({
      ssr: { resolve: { conditions } },
      resolve: { alias: mswNodeAliases },
      test: {
        environment: 'jsdom',
        include: ['src/**/*.test.{ts,tsx}'],
        setupFiles: ['src/test/setup.ts'],
        restoreMocks: true,
        // O padrão do Vitest é um worker por núcleo menos um: com a máquina ocupada, cada jsdom
        // recebe uma fatia pequena de CPU e a primeira renderização de um arquivo (rota, refresh,
        // /me e a consulta da tela pelo MSW) passa da espera de 1 s do `findBy*`. Metade dos
        // núcleos deixa folga para o processo principal e o resto da máquina, custando ~15% de tempo.
        maxWorkers: '50%',
        // Processado pelo Vite (e não importado direto pelo Node) para os aliases valerem.
        server: { deps: { inline: ['msw'] } },
      },
    }),
  ),
);
