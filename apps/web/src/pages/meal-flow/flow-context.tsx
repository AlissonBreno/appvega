import { createContext, use, type ReactNode } from 'react';
import { DialogTitle } from '~/components/ui/shadcn/dialog';

export type Flow = {
  /** Dia do fluxo (`?d=`, já validado). */
  date: string;
  mealId: string;
  /** Desktop: o fluxo é um diálogo e o título de cada tela é o título dele. */
  dialog: boolean;
  /** No celular, id do título da tela, que dá nome ao painel. */
  headingId: string;
};

export const FlowContext = createContext<Flow | null>(null);

export function useFlow(): Flow {
  const flow = use(FlowContext);
  if (!flow) throw new Error('useFlow fora do fluxo da refeição');
  return flow;
}

/** Marca do título da tela, para o foco inicial do diálogo. */
export const FLOW_HEADING_ATTR = 'data-flow-heading';

/** Ref estável: o título ganha o foco quando a tela entra (troca de rota dentro do fluxo). */
const focusOnMount = (element: HTMLElement | null) => element?.focus();

const headingClass =
  'rounded-sm text-xl leading-tight font-bold text-text outline-none focus-visible:ring-2 focus-visible:ring-ring';

/**
 * Título (h2) da tela do fluxo. A página tem um único h1, a data da Home; no desktop este é o
 * título do diálogo, no celular dá nome ao painel em tela cheia.
 */
export function FlowHeading({ children }: { children: ReactNode }) {
  const { dialog, headingId } = useFlow();
  const props = { ref: focusOnMount, tabIndex: -1, [FLOW_HEADING_ATTR]: '' };
  return dialog ? (
    <DialogTitle {...props} className={headingClass}>
      {children}
    </DialogTitle>
  ) : (
    <h2 {...props} id={headingId} className={headingClass}>
      {children}
    </h2>
  );
}
