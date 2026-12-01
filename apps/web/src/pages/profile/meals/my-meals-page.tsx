import { useQueryClient } from '@tanstack/react-query';
import { MAX_ACTIVE_MEALS, type Meal } from '@vega/domain';
import { Archive, ArrowDown, ArrowUp, ChevronLeft, Pencil } from 'lucide-react';
import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { Link } from 'react-router';
import { ApiRequestError } from '~/api/client';
import { useArchiveMeal, useMeals, useReorderMeals, useRestoreMeal } from '~/api/meals';
import { Button } from '~/components/ui/shadcn/button';
import { useOnline } from '~/hooks/use-online';
import { queryKeys } from '~/query/keys';
import { OfflineHint, writeErrorMessage } from '../profile-fields';
import { MealFormDialog, type MealDialogTarget } from './meal-form-dialog';

const LAST_ACTIVE = 'Pelo menos uma refeição precisa ficar ativa.';
const LIMIT_REACHED = `Limite de ${MAX_ACTIVE_MEALS} refeições ativas. Arquive uma para liberar espaço.`;

type Direction = 'up' | 'down';

/**
 * Para onde o foco vai quando o item focado some (arquivar, reativar). Cada pedido é um objeto
 * novo; a lista o atende uma vez, depois que os dados mudam.
 */
type FocusRequest = { target: 'heading' } | { target: 'meal'; id: string };
const opposite = (dir: Direction): Direction => (dir === 'up' ? 'down' : 'up');

/** Seção com título h2 focável (o foco vai para ele quando o item focado some da lista). */
function Section({
  title,
  headingRef,
  children,
}: {
  title: string;
  headingRef?: RefObject<HTMLHeadingElement | null>;
  children: ReactNode;
}) {
  const headingId = useId();
  return (
    <section
      aria-labelledby={headingId}
      className="flex flex-col gap-3 rounded-xl bg-surface p-4 ring-1 ring-foreground/10"
    >
      <h2
        id={headingId}
        ref={headingRef}
        tabIndex={-1}
        className="rounded-md text-lg font-semibold text-text outline-none focus-visible:ring-3 focus-visible:ring-ring"
      >
        {title}
      </h2>
      {children}
    </section>
  );
}

function MealLabel({ meal }: { meal: Meal }) {
  return (
    <>
      <span aria-hidden="true" className="w-8 shrink-0 text-center text-2xl">
        {meal.emoji}
      </span>
      <span className="min-w-0 flex-1 font-medium break-words text-text">{meal.name}</span>
    </>
  );
}

/** Confirmação de "Arquivar" na própria tela (alertdialog, foco em "Cancelar"; Esc cancela). */
function ArchiveConfirm({
  meal,
  archive,
  onCancel,
  onConfirm,
}: {
  meal: Meal;
  /** A mutação vem da lista, que continua montada quando este item some. */
  archive: ReturnType<typeof useArchiveMeal>;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const online = useOnline();
  const titleId = useId();
  const descriptionId = useId();
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    cancelRef.current?.focus();
  }, []);

  const cancel = () => {
    if (!archive.isPending) onCancel();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    cancel();
  };

  const error =
    archive.error instanceof ApiRequestError && archive.error.status === 422
      ? LAST_ACTIVE
      : writeErrorMessage(archive.error, 'Não foi possível arquivar. Tente de novo.');

  return (
    <div
      role="alertdialog"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      className="flex flex-col gap-3 rounded-xl border border-border bg-surface-nested/60 p-4"
    >
      <p id={titleId} className="text-base font-semibold text-text">
        Arquivar {meal.name}?
      </p>
      <p id={descriptionId} className="text-sm text-text-muted">
        Ela some dos dias sem registros nela. Os registros já feitos continuam no diário, e dá para
        reativar depois.
      </p>
      {archive.isError ? (
        <p role="alert" className="text-sm text-danger-text">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button ref={cancelRef} type="button" variant="outline" onClick={cancel} onKeyDown={onKeyDown}>
          Cancelar
        </Button>
        <Button
          type="button"
          variant="destructive"
          aria-busy={archive.isPending || undefined}
          disabled={archive.isPending || !online}
          onClick={() => {
            if (!archive.isPending) onConfirm();
          }}
          onKeyDown={onKeyDown}
        >
          Arquivar
        </Button>
      </div>
    </div>
  );
}

type ActiveProps = {
  meals: Meal[];
  online: boolean;
  /** Abre o diálogo: `null` cria uma refeição nova. */
  onEdit: (meal: Meal | null, opener: HTMLElement) => void;
  focusRequest: FocusRequest | null;
  onFocusRequest: (request: FocusRequest) => void;
};

/** Refeições ativas em ordem: subir, descer, editar e arquivar (UC13–UC15). */
function ActiveMeals({ meals, online, onEdit, focusRequest, onFocusRequest }: ActiveProps) {
  const client = useQueryClient();
  const reorder = useReorderMeals();
  const archive = useArchiveMeal();
  const listRef = useRef<HTMLOListElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const reasonId = useId();
  const [confirming, setConfirming] = useState<string | null>(null);
  // Depois de mover, o foco volta ao mesmo botão da refeição movida (ou ao oposto, se ficou desabilitado).
  const focusAfterMove = useRef<{ id: string; dir: Direction } | null>(null);
  const archiveOpener = useRef<string | null>(null);
  const handledFocus = useRef<FocusRequest | null>(null);

  useEffect(() => {
    const list = listRef.current;
    const moved = focusAfterMove.current;
    if (list && moved) {
      focusAfterMove.current = null;
      const item = list.querySelector(`[data-meal-id="${moved.id}"]`);
      const same = item?.querySelector<HTMLButtonElement>(`[data-move="${moved.dir}"]`);
      const other = item?.querySelector<HTMLButtonElement>(`[data-move="${opposite(moved.dir)}"]`);
      (same && !same.disabled ? same : other)?.focus();
    }
    // "Cancelar" na confirmação: o foco volta ao "Arquivar" da refeição.
    const canceled = archiveOpener.current;
    if (list && canceled && confirming === null) {
      archiveOpener.current = null;
      list.querySelector<HTMLButtonElement>(`[data-meal-id="${canceled}"] [data-archive]`)?.focus();
    }
  }, [meals, confirming]);

  // Arquivar ou reativar: o item focado saiu da sua lista; o foco vai ao título ou à refeição.
  useEffect(() => {
    if (!focusRequest || handledFocus.current === focusRequest) return;
    handledFocus.current = focusRequest;
    const row =
      focusRequest.target === 'meal'
        ? listRef.current?.querySelector<HTMLButtonElement>(
            `[data-meal-id="${focusRequest.id}"] [data-edit]`,
          )
        : null;
    (row ?? headingRef.current)?.focus();
  }, [meals, focusRequest]);

  const move = (index: number, dir: Direction) => {
    // Uma ordem por vez: cada PUT leva a lista inteira, e duas em voo poderiam chegar fora de ordem.
    if (reorder.isPending) return;
    const to = dir === 'up' ? index - 1 : index + 1;
    const current = meals[index];
    const other = meals[to];
    if (!current || !other) return;
    const next = [...meals];
    next[index] = other;
    next[to] = current;

    // Otimista: a lista muda na hora e volta atrás se o servidor recusar.
    const key = queryKeys.meals(false);
    const previous = client.getQueryData<Meal[]>(key);
    void client.cancelQueries({ queryKey: key });
    client.setQueryData<Meal[]>(key, next.map((meal, position) => ({ ...meal, position })));
    focusAfterMove.current = { id: current.id, dir };
    reorder.mutate(
      next.map((meal) => meal.id),
      {
        onError: () => {
          client.setQueryData(key, previous);
          void client.invalidateQueries({ queryKey: key });
        },
      },
    );
  };

  const single = meals.length <= 1;
  const atLimit = meals.length >= MAX_ACTIVE_MEALS;

  return (
    <Section title="Ativas" headingRef={headingRef}>
      <ol
        ref={listRef}
        aria-busy={reorder.isPending || undefined}
        className="flex flex-col divide-y divide-border"
      >
        {meals.map((meal, index) => (
          <li key={meal.id} data-meal-id={meal.id} className="flex flex-col gap-2 py-2">
            <div className="flex items-center gap-1">
              <MealLabel meal={meal} />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                data-move="up"
                disabled={index === 0 || !online}
                onClick={() => move(index, 'up')}
              >
                <ArrowUp aria-hidden="true" />
                <span className="sr-only">Subir {meal.name}</span>
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                data-move="down"
                disabled={index === meals.length - 1 || !online}
                onClick={() => move(index, 'down')}
              >
                <ArrowDown aria-hidden="true" />
                <span className="sr-only">Descer {meal.name}</span>
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                data-edit=""
                onClick={(event) => onEdit(meal, event.currentTarget)}
              >
                <Pencil aria-hidden="true" />
                <span className="sr-only">Editar {meal.name}</span>
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                data-archive=""
                disabled={single || !online || confirming === meal.id}
                aria-describedby={single ? reasonId : undefined}
                onClick={() => {
                  archive.reset();
                  setConfirming(meal.id);
                }}
              >
                <Archive aria-hidden="true" />
                <span className="sr-only">Arquivar {meal.name}</span>
              </Button>
            </div>
            {confirming === meal.id ? (
              <ArchiveConfirm
                meal={meal}
                archive={archive}
                onCancel={() => {
                  archiveOpener.current = meal.id;
                  setConfirming(null);
                }}
                onConfirm={() =>
                  archive.mutate(meal.id, {
                    onSuccess: () => {
                      setConfirming(null);
                      onFocusRequest({ target: 'heading' });
                    },
                  })
                }
              />
            ) : null}
          </li>
        ))}
      </ol>
      {single ? (
        <p id={reasonId} className="text-sm text-text-muted">
          {LAST_ACTIVE}
        </p>
      ) : null}
      {reorder.isError ? (
        <p role="alert" className="text-sm text-danger-text">
          {writeErrorMessage(reorder.error, 'Não foi possível mudar a ordem. Tente de novo.')}
        </p>
      ) : null}
      <AddMealButton atLimit={atLimit} online={online} onAdd={onEdit} />
    </Section>
  );
}

function AddMealButton({
  atLimit,
  online,
  onAdd,
}: {
  atLimit: boolean;
  online: boolean;
  onAdd: (meal: null, opener: HTMLElement) => void;
}) {
  const reasonId = useId();
  return (
    <div className="flex flex-col gap-2">
      <Button
        type="button"
        className="self-start"
        disabled={atLimit || !online}
        aria-describedby={atLimit ? reasonId : undefined}
        onClick={(event) => onAdd(null, event.currentTarget)}
      >
        Adicionar refeição
      </Button>
      {atLimit ? (
        <p id={reasonId} className="text-sm text-text-muted">
          {LIMIT_REACHED}
        </p>
      ) : null}
    </div>
  );
}

function restoreErrorMessage(error: unknown): string {
  if (error instanceof ApiRequestError && error.status === 409) {
    return 'Já existe uma refeição ativa com esse nome. Renomeie a outra antes de reativar.';
  }
  if (error instanceof ApiRequestError && error.status === 422) return LIMIT_REACHED;
  return writeErrorMessage(error, 'Não foi possível reativar. Tente de novo.');
}

/** Refeições arquivadas, com "Reativar" (UC16): voltam para o fim da lista. */
type ArchivedProps = {
  meals: Meal[];
  activeCount: number;
  online: boolean;
  /** A refeição reativada saiu desta lista (e o botão focado com ela). */
  onRestored: (id: string) => void;
};

function ArchivedMeals({ meals, activeCount, online, onRestored }: ArchivedProps) {
  const restore = useRestoreMeal();
  const reasonId = useId();
  const atLimit = activeCount >= MAX_ACTIVE_MEALS;
  return (
    <Section title="Arquivadas">
      {meals.length === 0 ? (
        <p className="text-sm text-text-muted">Nenhuma refeição arquivada.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border">
          {meals.map((meal) => {
            const pending = restore.isPending && restore.variables === meal.id;
            return (
              <li key={meal.id} className="flex flex-col gap-2 py-2">
                <div className="flex items-center gap-2">
                  <MealLabel meal={meal} />
                  <Button
                    type="button"
                    variant="outline"
                    aria-busy={pending || undefined}
                    aria-describedby={atLimit ? reasonId : undefined}
                    disabled={restore.isPending || atLimit || !online}
                    onClick={() =>
                      restore.mutate(meal.id, { onSuccess: () => onRestored(meal.id) })
                    }
                  >
                    <span aria-hidden="true">Reativar</span>
                    <span className="sr-only">Reativar {meal.name}</span>
                  </Button>
                </div>
                {restore.isError && restore.variables === meal.id ? (
                  <p role="alert" className="text-sm text-danger-text">
                    {restoreErrorMessage(restore.error)}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      {atLimit && meals.length > 0 ? (
        <p id={reasonId} className="text-sm text-text-muted">
          {LIMIT_REACHED}
        </p>
      ) : null}
    </Section>
  );
}

function LoadError({ what, retry }: { what: string; retry: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-2">
      <p className="text-danger-text">Não foi possível carregar {what}.</p>
      <Button type="button" variant="outline" onClick={retry}>
        Tentar de novo
      </Button>
    </div>
  );
}

/** `/perfil/refeicoes` (carregado sob demanda): as refeições do usuário (D1, UC11–UC16). */
export function Component() {
  const active = useMeals();
  const archived = useMeals({ archived: true });
  const online = useOnline();
  const [dialog, setDialog] = useState<MealDialogTarget | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const [focusRequest, setFocusRequest] = useState<FocusRequest | null>(null);

  const openDialog = (meal: Meal | null, from: HTMLElement) => {
    opener.current = from;
    setDialog(meal ? { kind: 'edit', meal } : { kind: 'create' });
  };

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      <Link
        to="/perfil"
        className="-ml-2 flex min-h-11 items-center gap-1 self-start rounded-lg px-2 text-sm font-medium text-text-muted outline-none hover:text-text focus-visible:ring-3 focus-visible:ring-ring"
      >
        <ChevronLeft aria-hidden="true" className="size-4" />
        Perfil
      </Link>
      <h1 className="text-2xl font-bold">Minhas refeições</h1>
      <p className="text-sm text-text-muted">
        A ordem daqui é a ordem do dia. Arquivar não apaga os registros: a refeição continua nos
        dias em que foi usada.
      </p>
      <OfflineHint online={online} />

      {active.data ? (
        <ActiveMeals
          meals={active.data}
          online={online}
          onEdit={openDialog}
          focusRequest={focusRequest}
          onFocusRequest={setFocusRequest}
        />
      ) : active.isPending ? (
        <p role="status" className="text-text-muted">
          Carregando as refeições…
        </p>
      ) : (
        <LoadError what="as refeições" retry={() => void active.refetch()} />
      )}

      {archived.data ? (
        <ArchivedMeals
          meals={archived.data}
          activeCount={active.data?.length ?? 0}
          online={online}
          onRestored={(id) => setFocusRequest({ target: 'meal', id })}
        />
      ) : archived.isPending ? null : (
        <LoadError what="as refeições arquivadas" retry={() => void archived.refetch()} />
      )}

      <MealFormDialog target={dialog} onClose={() => setDialog(null)} finalFocus={opener} />
    </div>
  );
}
