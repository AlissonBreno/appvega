import { todayLocal } from '@vega/domain';
import {
  createContext,
  use,
  useEffect,
  useId,
  useRef,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { matchPath, useBlocker, type Location } from 'react-router';
import { useIsConfirmingBatch } from '~/api/diary';
import { Button } from '~/components/ui/shadcn/button';
import { isIsoDay } from '~/pages/home/dates';
import { useBatchActions, useBatchState } from './batch-context';
import { useFlow } from './flow-context';

/** Libera a próxima saída do fluxo sem perguntar (lote confirmado com sucesso). */
const AllowExitContext = createContext<(() => void) | null>(null);

export function useAllowExit(): () => void {
  const allow = use(AllowExitContext);
  if (!allow) throw new Error('useAllowExit fora do DiscardGuard');
  return allow;
}

/** O destino continua no fluxo desta (data, refeição)? (busca, porção, lote, novo alimento) */
function staysInFlow(next: Location, date: string, mealId: string): boolean {
  const match = matchPath('/refeicao/:mealId/*', next.pathname);
  if (match?.params.mealId !== mealId) return false;
  const requested = new URLSearchParams(next.search).get('d');
  return (requested && isIsoDay(requested) ? requested : todayLocal()) === date;
}

/** Ida forçada ao login (sessão expirada ou logout): passa sem perguntar; o lote fica salvo. */
const isLogin = (next: Location): boolean => next.pathname === '/login';

/**
 * Proteção do lote (spec §9, D2): com itens, sair do fluxo da refeição — fechar, Esc, voltar do
 * navegador ou qualquer link — pede "Descartar o lote?" na própria tela. "Continuar" fica no
 * fluxo; "Descartar" limpa o lote e segue para onde ia. Entre as telas do fluxo não pergunta.
 * Com a confirmação em andamento, nenhuma navigação sai da tela (nem dentro do fluxo) e não há
 * "Descartar": o POST gravaria o lote de qualquer jeito.
 */
export function DiscardGuard({ children }: { children: ReactNode }) {
  const { date, mealId } = useFlow();
  const { batchId, items } = useBatchState();
  const { clear } = useBatchActions();
  const confirming = useIsConfirmingBatch(date, batchId);
  // Depois de confirmar o lote, a saída para a Home não pergunta (o clear() ainda não renderizou).
  const exitAllowed = useRef(false);
  const blocker = useBlocker(({ nextLocation }) => {
    if (exitAllowed.current || isLogin(nextLocation)) return false;
    if (confirming) return true;
    return items.length > 0 && !staysInFlow(nextLocation, date, mealId);
  });
  const blocked = blocker.state === 'blocked';

  const titleId = useId();
  const descriptionId = useId();
  const keepRef = useRef<HTMLButtonElement>(null);
  // Quem tinha o foco quando a pergunta abriu o recebe de volta em "Continuar".
  const returnFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (blocked) {
      const active = document.activeElement;
      if (active instanceof HTMLElement && active !== document.body) returnFocus.current = active;
      keepRef.current?.focus();
      return;
    }
    // "Continuar": o conteúdo já não está inerte, o foco volta para onde estava.
    const target = returnFocus.current;
    returnFocus.current = null;
    if (target?.isConnected) target.focus();
  }, [blocked]);

  const keep = () => blocker.reset?.();

  const discard = () => {
    exitAllowed.current = true;
    returnFocus.current = null;
    clear();
    blocker.proceed?.();
  };

  const allowExit = () => {
    exitAllowed.current = true;
  };

  const onKeyDown = (event: KeyboardEvent) => {
    // Esc na pergunta (o foco fica nos botões dela) é "Continuar", e não um novo "fechar".
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    keep();
  };

  return (
    <AllowExitContext value={allowExit}>
      {blocked ? (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-background/80 p-4 backdrop-blur-xs">
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-describedby={descriptionId}
            className="flex w-full max-w-sm flex-col gap-3 rounded-2xl border border-border bg-surface p-6 shadow-xl"
          >
            <p id={titleId} className="text-base font-semibold text-text">
              {confirming ? 'Confirmando o lote…' : 'Descartar o lote?'}
            </p>
            <p id={descriptionId} className="text-sm text-text-muted">
              {confirming
                ? 'Aguarde: o lote está sendo salvo e a tela muda sozinha quando terminar.'
                : items.length === 1
                  ? 'O item ainda não confirmado será perdido.'
                  : `Os ${items.length} itens ainda não confirmados serão perdidos.`}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button ref={keepRef} type="button" onClick={keep} onKeyDown={onKeyDown}>
                Continuar
              </Button>
              {confirming ? null : (
                <Button
                  type="button"
                  variant="destructive"
                  onClick={discard}
                  onKeyDown={onKeyDown}
                >
                  Descartar
                </Button>
              )}
            </div>
          </div>
        </div>
      ) : null}
      <div inert={blocked} className="contents">
        {children}
      </div>
    </AllowExitContext>
  );
}
