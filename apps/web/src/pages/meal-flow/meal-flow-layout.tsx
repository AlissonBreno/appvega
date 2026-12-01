import { todayLocal } from '@vega/domain';
import { X } from 'lucide-react';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { Link, Outlet, useMatch, useNavigate, useParams, useSearchParams } from 'react-router';
import { useDayMeal } from '~/api/diary';
import { buttonVariants } from '~/components/ui/shadcn/button';
import { Dialog, DialogContent, DialogDescription } from '~/components/ui/shadcn/dialog';
import { useDesktop } from '~/hooks/use-desktop';
import { cn } from '~/lib/utils';
import { dayHref, isIsoDay, longDate } from '~/pages/home/dates';
import { BatchProvider, useBatchState } from './batch-context';
import { DiscardGuard } from './discard-guard';
import { FLOW_HEADING_ATTR, FlowContext } from './flow-context';

/** Lido pelo `AppShell`: enquanto o fluxo está aberto, a barra de abas do celular some. */
export const handle = { coversShell: true };

/** Foco inicial do diálogo: o título da tela, como nas trocas de tela dentro do fluxo. */
const headingElement = () => document.querySelector<HTMLElement>(`[${FLOW_HEADING_ATTR}]`);

/** "Lote: N itens", levando à revisão do lote (fora da própria tela do lote). */
function BatchLink({ to }: { to: string }) {
  const { items } = useBatchState();
  const onBatchPage = useMatch('/refeicao/:mealId/lote');
  if (items.length === 0 || onBatchPage) return null;
  return (
    <Link to={to} className={cn(buttonVariants({ variant: 'outline' }), 'shrink-0')}>
      Lote: {items.length} {items.length === 1 ? 'item' : 'itens'}
    </Link>
  );
}

/** Celular: painel em tela cheia sobre a Home (que fica inerte), sem papel de diálogo. */
function FullScreenPanel({
  home,
  headingId,
  header,
  children,
}: {
  home: string;
  headingId: string;
  header: ReactNode;
  children: ReactNode;
}) {
  const navigate = useNavigate();
  // Quem tinha o foco ao abrir (o "+" da refeição) o recebe de volta ao fechar.
  const [opener] = useState(() => document.activeElement as HTMLElement | null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) void navigate(home);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [navigate, home]);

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
      className="fixed inset-0 z-50 flex flex-col overflow-y-auto overscroll-contain bg-background"
    >
      <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-border bg-background px-2 py-1 pt-[max(0.25rem,env(safe-area-inset-top))]">
        <Link to={home} aria-label="Fechar" className={buttonVariants({ variant: 'ghost', size: 'icon' })}>
          <X aria-hidden="true" />
        </Link>
        {header}
      </div>
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-4 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        {children}
      </div>
    </section>
  );
}

/**
 * Rota pai de `/refeicao/:mealId/*`, filha da Home: diálogo sobre a Home no desktop, tela cheia
 * no celular. Guarda o lote da (data, refeição) enquanto o fluxo está aberto.
 */
export function Component() {
  const { mealId = '' } = useParams();
  const [params] = useSearchParams();
  const requested = params.get('d');
  const date = requested && isIsoDay(requested) ? requested : todayLocal();
  const desktop = useDesktop();
  const navigate = useNavigate();
  const headingId = useId();
  const { data: meal } = useDayMeal(date, mealId);

  const home = dayHref(date);
  const context = meal ? `${meal.name} · ${longDate(date)}` : longDate(date);
  const batchLink = <BatchLink to={`/refeicao/${mealId}/lote?d=${date}`} />;
  const flow = { date, mealId, dialog: desktop, headingId };

  const content = (
    <FlowContext value={flow}>
      {/* Fechar, Esc e qualquer saída do fluxo navegam: com itens no lote, o guarda pergunta. */}
      <DiscardGuard>
        <Outlet />
      </DiscardGuard>
    </FlowContext>
  );

  return (
    <BatchProvider key={`${date}:${mealId}`} date={date} mealId={mealId}>
      {desktop ? (
        <Dialog
          open
          onOpenChange={(open) => {
            // Esc, clique fora ou "Fechar": volta para a Home do dia (a navegação desmonta o diálogo).
            if (!open) void navigate(home);
          }}
        >
          <DialogContent
            initialFocus={headingElement}
            className="flex max-h-[calc(100dvh-4rem)] flex-col gap-4 overflow-y-auto p-6 sm:max-w-xl"
          >
            <div className="flex min-h-11 items-center gap-2 pr-12">
              <DialogDescription className="min-w-0 flex-1">
                <span aria-hidden="true">{meal ? `${meal.emoji} ` : ''}</span>
                {context}
              </DialogDescription>
              {batchLink}
            </div>
            {content}
          </DialogContent>
        </Dialog>
      ) : (
        <FullScreenPanel
          home={home}
          headingId={headingId}
          header={
            <>
              <p className="min-w-0 flex-1 truncate text-sm text-text-muted">
                <span aria-hidden="true">{meal ? `${meal.emoji} ` : ''}</span>
                {context}
              </p>
              {batchLink}
            </>
          }
        >
          {content}
        </FullScreenPanel>
      )}
    </BatchProvider>
  );
}
