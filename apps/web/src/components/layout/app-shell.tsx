import type { ReactNode } from 'react';
import { useMatches } from 'react-router';
import { IosInstallHint } from '~/components/shared/ios-install-hint';
import { useDesktop } from '~/hooks/use-desktop';
import { usePinVisualViewport } from '~/hooks/use-pin-visual-viewport';
import { cn } from '~/lib/utils';
import { FloatingTabBar } from './floating-tab-bar';
import { Sidebar } from './sidebar';

/** Casca das telas principais: menu lateral no desktop, barra de abas flutuante no mobile. */
export function AppShell({ children }: { children: ReactNode }) {
  const desktop = useDesktop();
  // Rotas com `handle.coversShell` (o fluxo da refeição) cobrem a tela toda no celular.
  const covered = useMatches().some(
    (match) => (match.handle as { coversShell?: boolean } | undefined)?.coversShell,
  );
  usePinVisualViewport();
  return (
    <div className="flex h-dvh overflow-hidden">
      {desktop ? <Sidebar /> : null}
      <main
        id="conteudo"
        className={cn(
          'min-h-0 min-w-0 flex-1 p-4 pb-28 lg:pb-4',
          covered ? 'overflow-hidden' : 'overflow-y-auto',
        )}
      >
        <IosInstallHint />
        {children}
      </main>
      {desktop || covered ? null : <FloatingTabBar />}
    </div>
  );
}
