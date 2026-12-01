import type { Day, Entry } from '@vega/domain';
import { Plus } from 'lucide-react';
import { useId, useState } from 'react';
import { Link } from 'react-router';
import { Button, buttonVariants } from '~/components/ui/shadcn/button';
import { formatKcal } from '~/lib/format';
import { cn } from '~/lib/utils';
import { EntryRow, entryRemoveId } from './entry-row';

type Meal = Day['meals'][number];
type Props = {
  meal: Meal;
  date: string;
  online: boolean;
  onRemove: (entryId: string) => void;
};

/** Refeição do dia: registros, "+" para adicionar e remoção confirmada dentro do próprio card. */
export function MealCard({ meal, date, online, onRemove }: Props) {
  const headingId = useId();
  const [confirming, setConfirming] = useState<Entry | null>(null);
  const kcal = meal.entries.reduce((sum, entry) => sum + entry.kcal, 0);
  const add = `/refeicao/${meal.id}/buscar?d=${date}`;

  const closeConfirmation = (entry: Entry) => {
    setConfirming(null);
    document.getElementById(entryRemoveId(entry.id))?.focus();
  };

  return (
    <section
      aria-labelledby={headingId}
      className="flex flex-col gap-2 rounded-xl bg-surface p-4 ring-1 ring-foreground/10"
    >
      <header className="flex items-center gap-2">
        <h2 id={headingId} className="min-w-0 flex-1 text-base font-semibold text-text">
          <span aria-hidden="true">{meal.emoji} </span>
          {meal.name}
          {meal.archived ? <span className="text-sm font-normal text-text-muted"> (arquivada)</span> : null}
        </h2>
        <span className="text-sm text-text-muted">{formatKcal(kcal)}</span>
        <Link
          to={add}
          aria-label={`Adicionar alimento ao ${meal.name}`}
          aria-disabled={online ? undefined : true}
          tabIndex={online ? undefined : -1}
          onClick={(event) => {
            if (!online) event.preventDefault();
          }}
          className={cn(
            buttonVariants({ variant: 'secondary', size: 'icon' }),
            !online && 'pointer-events-none opacity-50',
          )}
        >
          <Plus aria-hidden="true" />
        </Link>
      </header>
      {meal.entries.length === 0 ? (
        <p className="text-sm text-text-muted">Nada registrado ainda.</p>
      ) : (
        <ul className="flex flex-col">
          {meal.entries.map((entry) => (
            <EntryRow
              key={entry.id}
              entry={entry}
              date={date}
              writable={online}
              onRemove={setConfirming}
            />
          ))}
        </ul>
      )}
      {confirming ? (
        <div role="alert" className="flex flex-col gap-2 rounded-lg bg-surface-nested p-3">
          <p className="text-sm font-medium text-text">Remover este alimento?</p>
          <p className="text-sm text-text-muted">{confirming.foodName}</p>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              ref={(element) => element?.focus()}
              onClick={() => closeConfirmation(confirming)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={!online}
              onClick={() => {
                onRemove(confirming.id);
                setConfirming(null);
              }}
            >
              Remover
            </Button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
