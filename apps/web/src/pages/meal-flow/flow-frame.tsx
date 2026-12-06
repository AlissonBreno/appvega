import { ArrowLeft, X } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Dialog, DialogContent } from '~/components/ui/shadcn/dialog';
import { cn } from '~/lib/utils';
import { FLOW_HEADING_ATTR, FlowHeading, useFlow } from './flow-context';

/** Foco inicial do diálogo: o título da tela, como nas trocas de tela dentro do fluxo. */
const headingElement = () => document.querySelector<HTMLElement>(`[${FLOW_HEADING_ATTR}]`);

type FullScreenPanelProps = {
  onClose: () => void;
  headingId: string;
  children: ReactNode;
};

/** Celular: painel em tela cheia (`100dvh`) sobre a Home (que fica inerte), sem papel de diálogo. */
const FullScreenPanel = ({ onClose, headingId, children }: FullScreenPanelProps) => {
  // Quem tinha o foco ao abrir (o "+" da refeição ou "Editar") o recebe de volta ao fechar.
  const [opener] = useState(() => document.activeElement as HTMLElement | null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  useEffect(() => () => opener?.focus(), [opener]);

  // A Home por baixo não rola junto com o painel (nem no "puxar" do fim da lista no iOS).
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  return (
    <section
      aria-labelledby={headingId}
      className="fixed inset-0 z-50 flex h-dvh w-full min-w-0 max-w-full flex-col overflow-hidden bg-background"
    >
      {children}
    </section>
  );
};

type FlowContainerProps = {
  desktop: boolean;
  headingId: string;
  onClose: () => void;
  children: ReactNode;
};

/**
 * Quadro do fluxo: diálogo de 640px/85vh (sem o X padrão do shadcn) no desktop e página `100dvh`
 * no celular. O cabeçalho, corpo rolável e rodapé fixo ficam em cada tela (`FlowScreen`).
 */
export const FlowContainer = ({ desktop, headingId, onClose, children }: FlowContainerProps) => {
  if (desktop) {
    return (
      <Dialog
        open
        onOpenChange={(open) => {
          // Esc ou clique fora: volta para a Home do dia (a navegação desmonta o diálogo).
          if (!open) onClose();
        }}
      >
        <DialogContent
          showCloseButton={false}
          initialFocus={headingElement}
          className="flex h-[85vh] max-h-[85vh] w-[min(640px,calc(100%-3rem))] max-w-[min(640px,calc(100%-3rem))] flex-col gap-0 overflow-hidden rounded-2xl border border-border bg-background p-0 text-foreground shadow-2xl ring-0 sm:max-w-[min(640px,calc(100%-3rem))]"
        >
          {children}
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <FullScreenPanel headingId={headingId} onClose={onClose}>
      {children}
    </FullScreenPanel>
  );
};

const headerButtonClass =
  'grid size-11 shrink-0 place-items-center rounded-full bg-surface-nested text-text outline-none transition-transform hover:scale-95 focus-visible:ring-3 focus-visible:ring-ring';

type FlowScreenProps = {
  title: ReactNode;
  subtitle?: ReactNode;
  onBack?: () => void;
  backLabel?: string;
  onClose?: () => void;
  closeLabel?: string;
  bodyClassName?: string;
  footer?: ReactNode;
  children: ReactNode;
};

/**
 * Estrutura padrão de toda tela dentro do fluxo: cabeçalho fixo (voltar, título, subtítulo,
 * fechar), corpo rolável e rodapé fixo opcional.
 */
export const FlowScreen = ({
  title,
  subtitle,
  onBack,
  backLabel = 'Voltar',
  onClose,
  closeLabel = 'Fechar',
  bodyClassName,
  footer,
  children,
}: FlowScreenProps) => {
  const { dialog } = useFlow();

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <header
        className={cn(
          'shrink-0 border-b border-border bg-surface px-4 py-4',
          !dialog && 'pt-[max(1rem,env(safe-area-inset-top))]',
        )}
      >
        <div className="flex items-center gap-3">
          {onBack ? (
            <button
              type="button"
              aria-label={backLabel}
              onClick={onBack}
              className={headerButtonClass}
            >
              <ArrowLeft aria-hidden="true" className="size-5" />
            </button>
          ) : null}
          <div className="min-w-0 flex-1">
            <FlowHeading>{title}</FlowHeading>
            {subtitle ? (
              <p className="truncate text-sm leading-[21px] text-text-muted">{subtitle}</p>
            ) : null}
          </div>
          {onClose ? (
            <button
              type="button"
              aria-label={closeLabel}
              onClick={onClose}
              className={headerButtonClass}
            >
              <X aria-hidden="true" className="size-5" />
            </button>
          ) : null}
        </div>
      </header>

      <div
        className={cn(
          'min-h-0 flex-1 overflow-y-auto overscroll-contain p-4',
          !footer && !dialog && 'pb-[max(1rem,env(safe-area-inset-bottom))]',
          bodyClassName,
        )}
      >
        {children}
      </div>

      {footer ? (
        <div
          className={cn(
            'shrink-0 border-t border-border bg-surface p-4',
            !dialog && 'pb-[max(1rem,env(safe-area-inset-bottom))]',
          )}
        >
          {footer}
        </div>
      ) : null}
    </div>
  );
};
