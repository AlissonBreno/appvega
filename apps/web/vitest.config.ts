import { defineConfig, mergeConfig } from 'vitest/config';
import viteConfig from './vite.config.ts';

// O ambiente SSR do Vite substitui as condições padrão: repetimos as padrão após '@vega/source',
// que faz o @vega/domain resolver para o código-fonte em vez do dist/. Os testes rodam no Node:
// 'node' em vez de 'browser', senão o `msw/node` resolve os interceptadores de Node como `null`.
const conditions = ['@vega/source', 'module', 'node', 'development|production'];

export default defineConfig((env) =>
  mergeConfig(
    viteConfig(env),
    defineConfig({
      ssr: { resolve: { conditions } },
      test: {
        environment: 'jsdom',
        include: ['src/**/*.test.{ts,tsx}'],
        setupFiles: ['src/test/setup.ts'],
        restoreMocks: true,
      },
    }),
  ),
);
