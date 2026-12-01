import type { Entry } from '@vega/domain';
import { Trash2 } from 'lucide-react';
import { Link } from 'react-router';
import { Button } from '~/components/ui/shadcn/button';
import { formatGrams, formatKcal } from '~/lib/format';

/** Id provisório de um lote otimista (`<batchId>:<i>`): ainda não existe na API. */
export const isProvisional = (id: string): boolean => id.includes(':');

type Props = {
  entry: Entry;
  date: string;
  /** Sem conexão ou com registro provisório: sem editar nem remover. */
  writable: boolean;
  onRemove: (entry: Entry) => void;
};

export function entryRemoveId(entryId: string): string {
  return `remover-${entryId}`;
}

export function EntryRow({ entry, date, writable, onRemove }: Props) {
  const provisional = isProvisional(entry.id);
  const summary = (
    <>
      <span aria-hidden="true" className="text-xl">
        {entry.foodEmoji}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium text-text">{entry.foodName}</span>
        <span className="block text-xs text-text-muted">
          {formatGrams(entry.grams)} · {formatKcal(entry.kcal)}
        </span>
      </span>
    </>
  );
  return (
    <li className="flex items-center gap-1">
      {provisional ? (
        <span className="flex min-h-11 min-w-0 flex-1 items-center gap-3">{summary}</span>
      ) : (
        <Link
          to={`/registro/${entry.id}?d=${date}`}
          className="flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring"
        >
          {/* Sem aria-label: o nome é "Editar" mais o texto visível (WCAG 2.5.3). */}
          <span className="sr-only">Editar</span>{' '}
          {summary}
        </Link>
      )}
      <Button
        id={entryRemoveId(entry.id)}
        type="button"
        variant="ghost"
        size="icon"
        disabled={!writable || provisional}
        aria-label={`Remover ${entry.foodName}, ${formatGrams(entry.grams)}`}
        onClick={() => onRemove(entry)}
      >
        <Trash2 aria-hidden="true" />
      </Button>
    </li>
  );
}
