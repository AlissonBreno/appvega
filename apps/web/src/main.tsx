import { CSPProvider } from '@base-ui/react/csp-provider';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Toaster } from '~/components/ui/shadcn/toast';
import { ThemeProvider } from '~/theme/theme-provider';
import { RouterProvider } from 'react-router';
import { handlePreloadError } from './lib/preload-reload';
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
          <RouterProvider router={router} />
        </Toaster>
      </ThemeProvider>
    </CSPProvider>
  </StrictMode>,
);
