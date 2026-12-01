import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import babel from '@rolldown/plugin-babel';
import tailwindcss from '@tailwindcss/vite';
import react, { reactCompilerPreset } from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
  version: string;
};

const FONT_FILE = /\.(woff2?|ttf|otf|eot)$/i;

/**
 * Service worker (spec §9, RNF03): guarda só a casca do app (HTML, JS, CSS, fontes e ícones) para
 * ele abrir sem rede. Os dados offline são do TanStack Query no IndexedDB; o SW nunca guarda
 * respostas da `/api` (autenticadas: vazariam entre sessões), por isso não há `runtimeCaching`.
 */
const pwa = () =>
  VitePWA({
    registerType: 'autoUpdate',
    // Registro por arquivo externo (registerSW.js): a CSP não aceita script inline.
    injectRegister: 'script',
    includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
    manifest: {
      name: 'VEGA',
      short_name: 'VEGA',
      lang: 'pt-BR',
      start_url: '/',
      scope: '/',
      display: 'standalone',
      theme_color: '#10B37D',
      background_color: '#020617',
      icons: [
        { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
        {
          src: '/icons/icon-maskable-512.png',
          sizes: '512x512',
          type: 'image/png',
          purpose: 'maskable',
        },
      ],
    },
    workbox: {
      globPatterns: ['**/*.{js,css,html,woff,woff2,png,svg}'],
      navigateFallback: 'index.html',
      navigateFallbackDenylist: [/^\/api\//],
      cleanupOutdatedCaches: true,
      // Com `injectRegister: 'script'` o plugin não liga isto (só no 'auto'): sem eles, o app
      // instalado continua na versão antiga até todas as janelas fecharem. Garantido no build por
      // scripts/check-sw-update.mjs.
      skipWaiting: true,
      clientsClaim: true,
    },
  });

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const apiTarget = env.VITE_API_PROXY_TARGET || 'http://localhost:3000';
  const proxy = { '/api': { target: apiTarget, changeOrigin: true } };

  return {
    plugins: [
      react(),
      babel({ presets: [reactCompilerPreset()] }),
      tailwindcss(),
      // Nos testes (Vitest) o service worker não tem papel.
      ...(mode === 'test' ? [] : [pwa()]),
    ],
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
