import { Outlet } from 'react-router';
import { AppShell } from './app-shell';

/** Rota de layout das telas com navegação (Início, Perfil). */
export function ShellLayout() {
  return (
    <AppShell>
      <Outlet />
    </AppShell>
  );
}
