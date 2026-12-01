import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import babel from '@rolldown/plugin-babel';
import tailwindcss from '@tailwindcss/vite';
import react, { reactCompilerPreset } from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
  version: string;
};

const FONT_FILE = /\.(woff2?|ttf|otf|eot)$/i;

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const apiTarget = env.VITE_API_PROXY_TARGET || 'http://localhost:3000';
  const proxy = { '/api': { target: apiTarget, changeOrigin: true } };

  return {
    plugins: [react(), babel({ presets: [reactCompilerPreset()] }), tailwindcss()],
    define: { __APP_VERSION__: JSON.stringify(pkg.version) },
    resolve: {
      // '@vega/source' faz o @vega/domain resolver para o código-fonte em vez do dist/.
      conditions: ['@vega/source', 'module', 'browser', 'development|production'],
      alias: { '~': fileURLToPath(new URL('./src', import.meta.url)) },
    },
    server: { proxy },
    preview: { proxy },
    build: {
      target: ['es2022', 'safari16.4', 'chrome120', 'firefox120', 'edge120'],
      // CSP `font-src 'self'`: fontes nunca viram data: URI.
      assetsInlineLimit: (filePath: string) => (FONT_FILE.test(filePath) ? false : undefined),
    },
  };
});
