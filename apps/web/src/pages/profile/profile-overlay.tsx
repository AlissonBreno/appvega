import { X } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { DialogTitle } from '~/components/ui/shadcn/dialog';
import { useDesktop } from '~/hooks/use-desktop';
import { cn } from '~/lib/utils';
import { FLOW_HEADING_ATTR } from '~/pages/meal-flow/flow-context';
import { FlowContainer } from '~/pages/meal-flow/flow-frame';

type ProfileOverlayProps = {
  title: string;
  subtitle?: ReactNode;
  children: ReactNode;
};

const focusOnMount = (element: HTMLElement | null) => {
  element?.focus();
};

const headingClass =
  'rounded-sm text-xl leading-tight font-bold text-text outline-none focus-visible:ring-2 focus-visible:ring-ring';

const closeButtonClass =
  'grid size-11 shrink-0 place-items-center rounded-full bg-surface-nested text-text outline-none transition-transform hover:scale-95 focus-visible:ring-3 focus-visible:ring-ring';

/**
 * O mesmo quadro do fluxo da refeição: diálogo de 640px/85vh no desktop e página `100dvh`
 * no celular. Fechar volta para `/perfil`.
 */
export const ProfileOverlay = ({ title, subtitle, children }: ProfileOverlayProps) => {
  const desktop = useDesktop();
  const navigate = useNavigate();
  const headingId = useId();
  const close = () => void navigate('/perfil', { replace: true });
  const headingProps = { ref: focusOnMount, tabIndex: -1 as const, [FLOW_HEADING_ATTR]: '' };

  return (
    <FlowContainer desktop={desktop} headingId={headingId} onClose={close}>
      <div className="flex min-h-0 w-full min-w-0 flex-1 flex-col overflow-hidden">
        <header
          className={cn(
            'shrink-0 min-w-0 border-b border-border bg-surface px-4 py-4',
            !desktop && 'pt-[max(1rem,env(safe-area-inset-top))]',
          )}
        >
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              {desktop ? (
                <DialogTitle {...headingProps} id={headingId} className={headingClass}>
                  {title}
                </DialogTitle>
              ) : (
                <h2 {...headingProps} id={headingId} className={headingClass}>
                  {title}
                </h2>
              )}
              {subtitle ? (
                <p className="truncate text-sm leading-[21px] text-text-muted">{subtitle}</p>
              ) : null}
            </div>
            <button type="button" aria-label="Fechar" onClick={close} className={closeButtonClass}>
              <X aria-hidden="true" className="size-5" />
            </button>
          </div>
        </header>
        <div
          className={cn(
            'min-h-0 w-full min-w-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain p-4',
            !desktop && 'pb-[max(1rem,env(safe-area-inset-bottom))]',
          )}
        >
          {children}
        </div>
      </div>
    </FlowContainer>
  );
};
