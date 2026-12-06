import { Share, SquarePlus, X } from 'lucide-react';
import { useState } from 'react';
import { Button } from '~/components/ui/shadcn/button';

/**
 * Marca que a dica já foi dispensada neste aparelho. Fica no logout, como o tema: é preferência
 * do aparelho (spec §11.1: o `localStorage` guarda a dica de instalação do iOS).
 */
export const IOS_HINT_DISMISSED_KEY = 'vega:ios-hint-dismissed';

/** iPhone ou iPad; o iPadOS se identifica como "Macintosh", e só ele tem toque entre os Macs. */
function isIos(): boolean {
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

/** Já aberto pela Tela de Início (`navigator.standalone` é só do Safari do iOS). */
function isStandalone(): boolean {
  const nav = navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
}

function wasDismissed(): boolean {
  try {
    return localStorage.getItem(IOS_HINT_DISMISSED_KEY) !== null;
  } catch {
    return false; // sem storage (modo privado): mostra; fechar vale só para esta visita
  }
}

const shouldShow = (): boolean => isIos() && !isStandalone() && !wasDismissed();

/**
 * Faixa (não é modal) que ensina a instalar o app no iPhone e no iPad, onde o Safari não oferece
 * a instalação sozinho. Aparece até ser fechada.
 */
export function IosInstallHint() {
  const [visible, setVisible] = useState(shouldShow);
  if (!visible) return null;

  const dismiss = () => {
    setVisible(false);
    try {
      localStorage.setItem(IOS_HINT_DISMISSED_KEY, '1');
    } catch {
      // sem storage: a dica volta na próxima visita
    }
  };

  return (
    <section
      aria-label="Instalar o VEGA"
      className="mb-4 flex items-start gap-3 rounded-xl border border-border bg-surface-nested p-3 pl-4 text-sm text-text"
    >
      <div className="min-w-0 flex-1 space-y-1 py-1">
        <p className="font-semibold">Instale o VEGA no seu aparelho</p>
        <p className="text-text-muted">
          No Safari, toque em{' '}
          <span className="inline-flex items-center gap-1 font-medium text-text">
            <Share aria-hidden="true" className="size-4" />
            Compartilhar
          </span>{' '}
          e depois em{' '}
          <span className="inline-flex items-center gap-1 font-medium text-text">
            <SquarePlus aria-hidden="true" className="size-4" />
            Adicionar à Tela de Início
          </span>
          .
        </p>
      </div>
      <Button variant="ghost" size="icon" aria-label="Fechar dica" onClick={dismiss}>
        <X aria-hidden="true" />
      </Button>
    </section>
  );
}
