import { CSPProvider } from '@base-ui/react/csp-provider';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Toaster } from '~/components/ui/shadcn/toast';
import { ThemeProvider } from '~/theme/theme-provider';
import { App } from './app';
import './styles/globals.css';

const root = document.getElementById('root');
if (!root) throw new Error('Elemento #root não encontrado');

createRoot(root).render(
  <StrictMode>
    {/* CSP `style-src 'self'`: o Base UI não injeta <style>; os estilos vêm das classes. */}
    <CSPProvider disableStyleElements>
      <ThemeProvider>
        <Toaster>
          <App />
        </Toaster>
      </ThemeProvider>
    </CSPProvider>
  </StrictMode>,
);
