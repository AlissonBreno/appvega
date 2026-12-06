// Primeiro import: desliga o JIT do zod antes de qualquer schema existir (CSP sem unsafe-eval).
import './lib/zod-jitless';
import { CSPProvider } from '@base-ui/react/csp-provider';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Toaster } from '~/components/ui/shadcn/toast';
import { ThemeProvider } from '~/theme/theme-provider';
import { RouterProvider } from 'react-router';
import { handlePreloadError } from './lib/preload-reload';
import { onCacheRestored, persistOptions } from './query/persist';
import { queryClient } from './query/query-client';
import { createAppRouter } from './router';
import './styles/globals.css';

// Chunk lazy que falha após um deploy novo: recarrega para pegar os arquivos atuais.
window.addEventListener('vite:preloadError', handlePreloadError);

const router = createAppRouter();
const root = document.getElementById('root');
if (!root) throw new Error('Elemento #root não encontrado');

createRoot(root).render(
  <StrictMode>
    {/* CSP `style-src 'self'`: o Base UI não injeta <style>; os estilos vêm das classes. */}
    <CSPProvider disableStyleElements>
      <ThemeProvider>
        <Toaster>
          {/* Cache do TanStack Query persistido no IndexedDB: dias já vistos abrem sem rede. */}
          <PersistQueryClientProvider
            client={queryClient}
            persistOptions={persistOptions}
            onSuccess={() => onCacheRestored(queryClient)}
          >
            <RouterProvider router={router} />
          </PersistQueryClientProvider>
        </Toaster>
      </ThemeProvider>
    </CSPProvider>
  </StrictMode>,
);
