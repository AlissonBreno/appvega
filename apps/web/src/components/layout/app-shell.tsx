import type { ReactNode } from 'react';
import { useDesktop } from '~/hooks/use-desktop';
import { FloatingTabBar } from './floating-tab-bar';
import { Sidebar } from './sidebar';

/** Casca das telas principais: menu lateral no desktop, barra de abas flutuante no mobile. */
export function AppShell({ children }: { children: ReactNode }) {
  const desktop = useDesktop();
  return (
    <div className="flex min-h-dvh">
      {desktop ? <Sidebar /> : null}
      <main id="conteudo" className="min-w-0 flex-1 p-4 pb-28 lg:pb-4">
        {children}
      </main>
      {desktop ? null : <FloatingTabBar />}
    </div>
  );
}
