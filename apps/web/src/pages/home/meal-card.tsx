import type { Day, Entry, Macros } from '@vega/domain';
import { ChevronDown, Plus } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Button } from '~/components/ui/shadcn/button';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '~/components/ui/shadcn/collapsible';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '~/components/ui/shadcn/dialog';
import { formatGrams, formatKcalNumber } from '~/lib/format';
import { cn } from '~/lib/utils';
import { EntryRow, entryRemoveId } from './entry-row';

type Meal = Day['meals'][number];

type MealCardProps = {
  meal: Meal;
  goals: Macros;
  date: string;
  online: boolean;
  open: boolean;
  onToggle: () => void;
  onRemove: (entryId: string) => void;
};

const share = (grams: number, goal: number): number => (goal > 0 ? Math.max(grams, 0) / goal : 0);

/** Card recolhível de refeição: cabeçalho, barra de macros, linhas de alimentos e subtotal. */
export const MealCard = ({
  meal,
  goals,
  date,
  online,
  open,
  onToggle,
  onRemove,
}: MealCardProps) => {
  const headingId = useId();
  const summaryRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const [revealedEntryId, setRevealedEntryId] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<Entry | null>(null);

  const mealKcal = meal.entries.reduce((sum, entry) => sum + entry.kcal, 0);
  const mealMacros = meal.entries.reduce(
    (sum, entry) => ({
      carbG: sum.carbG + entry.carbG,
      proteinG: sum.proteinG + entry.proteinG,
      fatG: sum.fatG + entry.fatG,
    }),
    { carbG: 0, proteinG: 0, fatG: 0 },
  );

  const rawFractions = [
    share(mealMacros.carbG, goals.carbG),
    share(mealMacros.proteinG, goals.proteinG),
    share(mealMacros.fatG, goals.fatG),
  ];
  const fractionSum = rawFractions.reduce((sum, value) => sum + value, 0);
  const scale = fractionSum > 1 ? 1 / fractionSum : 1;
  const segments = [
    { key: 'carb', fraction: rawFractions[0]! * scale, color: 'bg-carb' },
    { key: 'protein', fraction: rawFractions[1]! * scale, color: 'bg-protein' },
    { key: 'fat', fraction: rawFractions[2]! * scale, color: 'bg-fat' },
  ].filter((segment) => segment.fraction > 0);

  const addHref = `/refeicao/${meal.id}/buscar?d=${date}`;
  const activeRevealedId = open ? revealedEntryId : null;

  const openConfirmation = (entry: Entry) => {
    returnFocusRef.current = document.getElementById(entryRemoveId(entry.id));
    setConfirming(entry);
  };

  const closeConfirmation = () => {
    setConfirming(null);
  };

  const confirmRemoval = () => {
    if (!confirming) return;
    const id = confirming.id;
    returnFocusRef.current = summaryRef.current;
    setConfirming(null);
    onRemove(id);
  };

  return (
    <section
      aria-labelledby={headingId}
      className="overflow-clip rounded-[20px] border border-border bg-surface"
    >
      <Collapsible
        open={open}
        onOpenChange={(nextOpen) => {
          if (nextOpen !== open) onToggle();
        }}
      >
        <div className={cn('p-4', open && meal.entries.length > 0 && 'pb-0')}>
          <div className="flex items-center gap-4">
            <h3 id={headingId} className="min-w-0 flex-1">
              <CollapsibleTrigger
                ref={summaryRef}
                type="button"
                className="flex w-full min-w-0 items-center gap-4 rounded-lg text-left outline-none focus-visible:ring-3 focus-visible:ring-ring"
              >
                <span aria-hidden="true" className="shrink-0 text-[28px] leading-8">
                  {meal.emoji}
                </span>
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-base leading-[21px] font-bold text-text">
                    {meal.name}
                    {meal.archived ? (
                      <span className="text-xs font-normal text-text-muted"> (arquivada)</span>
                    ) : null}
                  </span>
                  <span className="text-xs leading-[17px] font-normal text-text-muted">
                    {meal.entries.length} itens
                  </span>
                </span>
              </CollapsibleTrigger>
            </h3>

            <div className="flex shrink-0 flex-col items-center">
              <strong className="text-base leading-[21px] font-bold text-text">
                {formatKcalNumber(mealKcal)}
              </strong>
              <span className="text-xs leading-[17px] text-text-muted">kcal</span>
            </div>

            {online ? (
              <Link
                to={addHref}
                aria-label={`Adicionar alimento ao ${meal.name}`}
                className="grid size-9 shrink-0 place-items-center rounded-full bg-text text-surface outline-none transition-transform hover:scale-95 focus-visible:ring-3 focus-visible:ring-ring"
              >
                <Plus aria-hidden="true" className="size-4" />
              </Link>
            ) : (
              <button
                type="button"
                disabled
                aria-label={`Adicionar alimento ao ${meal.name} (indisponível offline)`}
                className="grid size-9 shrink-0 place-items-center rounded-full bg-text text-surface opacity-50 outline-none disabled:pointer-events-none"
              >
                <Plus aria-hidden="true" className="size-4" />
              </button>
            )}

            <CollapsibleTrigger
              type="button"
              aria-label={`${open ? 'Recolher' : 'Expandir'} ${meal.name}`}
              className="grid h-9 w-6 shrink-0 place-items-center rounded-md text-text-muted outline-none focus-visible:ring-3 focus-visible:ring-ring"
            >
              <ChevronDown
                aria-hidden="true"
                className={cn('size-4 transition-transform duration-200', open && 'rotate-180')}
              />
            </CollapsibleTrigger>
          </div>

          <div
            aria-hidden="true"
            className="mt-3 flex h-1.5 gap-0.5 overflow-hidden rounded-full bg-border"
          >
            {segments.map((segment) => (
              <i
                key={segment.key}
                className={`block h-full shrink grow-0 rounded-full ${segment.color}`}
                style={{ flexBasis: `${segment.fraction * 100}%` }}
              />
            ))}
          </div>
        </div>

        <CollapsibleContent className="overflow-clip">
          {meal.entries.length > 0 ? (
            <>
              <ul className="mt-3 flex flex-col px-4">
                {meal.entries.map((entry) => (
                  <EntryRow
                    key={entry.id}
                    entry={entry}
                    date={date}
                    writable={online}
                    revealed={activeRevealedId === entry.id}
                    onToggleReveal={() =>
                      setRevealedEntryId((current) => (current === entry.id ? null : entry.id))
                    }
                    onRemove={openConfirmation}
                  />
                ))}
              </ul>
              <div className="flex items-center justify-between gap-4 bg-border p-4">
                <strong className="text-base leading-[21px] font-bold text-text">Subtotal</strong>
                <div className="flex items-center gap-3">
                  <span className="inline-flex items-center gap-1 text-xs leading-[17px]">
                    <span className="font-medium text-carb">C</span>
                    <span className="text-text-muted">{formatGrams(mealMacros.carbG)}</span>
                  </span>
                  <span className="inline-flex items-center gap-1 text-xs leading-[17px]">
                    <span className="font-medium text-protein">P</span>
                    <span className="text-text-muted">{formatGrams(mealMacros.proteinG)}</span>
                  </span>
                  <span className="inline-flex items-center gap-1 text-xs leading-[17px]">
                    <span className="font-medium text-fat">G</span>
                    <span className="text-text-muted">{formatGrams(mealMacros.fatG)}</span>
                  </span>
                </div>
              </div>
            </>
          ) : null}
        </CollapsibleContent>
      </Collapsible>

      <Dialog
        open={confirming !== null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) closeConfirmation();
        }}
      >
        <DialogContent
          showCloseButton={false}
          initialFocus={cancelRef}
          finalFocus={returnFocusRef}
        >
          <DialogHeader>
            <DialogTitle>Remover este alimento?</DialogTitle>
            {confirming ? (
              <DialogDescription>
                {confirming.foodName} ({formatGrams(confirming.grams)})
              </DialogDescription>
            ) : null}
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" ref={cancelRef} onClick={closeConfirmation}>
              Cancelar
            </Button>
            <Button type="button" variant="destructive" disabled={!online} onClick={confirmRemoval}>
              Remover
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
};
