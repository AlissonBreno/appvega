import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// Os testes rodam no ambiente SSR do Vite, cujas condições substituem as padrão:
// por isso repetimos as padrão ('module', 'node', 'development|production') após '@vega/source',
// que faz o @vega/domain resolver para o código-fonte em vez do dist/.
const conditions = ['@vega/source', 'module', 'node', 'development|production'];

export default defineConfig({
  // SWC no lugar do esbuild: emite o metadata de decorators que a injeção do Nest exige.
  plugins: [swc.vite({ module: { type: 'es6' } })],
  resolve: { conditions },
  ssr: { resolve: { conditions } },
  test: {
    include: ['test/**/*.test.ts', 'src/**/*.test.ts'],
    globalSetup: ['test/support/global-setup.ts'],
    setupFiles: ['test/support/env.ts'],
    // Todos os arquivos compartilham um único Postgres.
    fileParallelism: false,
    hookTimeout: 120_000,
    testTimeout: 30_000,
  },
});
