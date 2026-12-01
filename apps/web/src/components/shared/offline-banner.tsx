import { WifiOff } from 'lucide-react';
import { useOnline } from '~/hooks/use-online';

/** Faixa fixa no topo enquanto não há conexão: leitura do cache, escrita desabilitada. */
export function OfflineBanner() {
  const online = useOnline();
  return (
    <div role="status" aria-live="polite">
      {online ? null : (
        <p className="flex items-center justify-center gap-2 border-b border-border bg-surface-nested px-4 py-2 text-center text-sm text-text">
          <WifiOff aria-hidden="true" className="size-4 shrink-0" />
          Você está offline. Dá para consultar, mas não alterar.
        </p>
      )}
    </div>
  );
}
