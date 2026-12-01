import type { Day, Entry } from '@vega/domain';
import { Plus } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Button, buttonVariants } from '~/components/ui/shadcn/button';
import { formatKcal } from '~/lib/format';
import { EntryRow, entryRemoveId } from './entry-row';

/** Ref estável: foca o elemento só quando ele entra na tela (não a cada render). */
const focusOnMount = (element: HTMLElement | null) => element?.focus();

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
  const headingRef = useRef<HTMLHeadingElement>(null);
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
        <h2
          id={headingId}
          ref={headingRef}
          tabIndex={-1}
          className="min-w-0 outline-none flex-1 text-base font-semibold text-text">
          <span aria-hidden="true">{meal.emoji} </span>
          {meal.name}
          {meal.archived ? <span className="text-sm font-normal text-text-muted"> (arquivada)</span> : null}
        </h2>
        <span className="text-sm text-text-muted">{formatKcal(kcal)}</span>
        {online ? (
          <Link
            to={add}
            aria-label={`Adicionar alimento ao ${meal.name}`}
            className={buttonVariants({ variant: 'secondary', size: 'icon' })}
          >
            <Plus aria-hidden="true" />
          </Link>
        ) : (
          <Button
            type="button"
            variant="secondary"
            size="icon"
            disabled
            aria-label={`Adicionar alimento ao ${meal.name} (indisponível offline)`}
          >
            <Plus aria-hidden="true" />
          </Button>
        )}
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
              ref={focusOnMount}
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
                headingRef.current?.focus();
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
