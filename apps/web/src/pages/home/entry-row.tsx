import type { Entry } from '@vega/domain';
import { GripVertical, Pencil, Trash2 } from 'lucide-react';
import { Link } from 'react-router';
import { formatGrams, formatKcalNumber } from '~/lib/format';
import { cn } from '~/lib/utils';

/** Id provisório de um lote otimista (`<batchId>:<i>`): ainda não existe na API. */
export const isProvisional = (id: string): boolean => id.includes(':');

export const entryRemoveId = (entryId: string): string => `remover-${entryId}`;

type EntryRowProps = {
  entry: Entry;
  date: string;
  /** Sem conexão ou com registro provisório: sem remover; provisório também não edita. */
  writable: boolean;
  /** No celular, o toque no grip revela as ações desta linha. */
  revealed: boolean;
  onToggleReveal: () => void;
  onRemove: (entry: Entry) => void;
};

export const EntryRow = ({
  entry,
  date,
  writable,
  revealed,
  onToggleReveal,
  onRemove,
}: EntryRowProps) => {
  const provisional = isProvisional(entry.id);

  return (
    <li className="group flex items-center gap-4 border-t border-border py-3">
      <span aria-hidden="true" className="w-8 shrink-0 text-center text-2xl leading-7">
        {entry.foodEmoji}
      </span>

      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex items-center gap-2">
          <strong className="truncate text-base leading-[21px] font-bold text-text">
            {entry.foodName}
          </strong>
          <span className="shrink-0 text-base leading-[21px] text-text-muted">
            {formatGrams(entry.grams)}
          </span>
        </div>
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1 text-xs leading-[17px]">
            <span className="font-medium text-carb">C</span>
            <span className="text-text-muted">{formatGrams(entry.carbG)}</span>
          </span>
          <span className="inline-flex items-center gap-1 text-xs leading-[17px]">
            <span className="font-medium text-protein">P</span>
            <span className="text-text-muted">{formatGrams(entry.proteinG)}</span>
          </span>
          <span className="inline-flex items-center gap-1 text-xs leading-[17px]">
            <span className="font-medium text-fat">G</span>
            <span className="text-text-muted">{formatGrams(entry.fatG)}</span>
          </span>
        </div>
      </div>

      <div className="flex shrink-0 flex-col items-center">
        <strong className="text-base leading-[21px] font-bold text-text">
          {formatKcalNumber(entry.kcal)}
        </strong>
        <span className="text-xs leading-[17px] text-text-muted">kcal</span>
      </div>

      <button
        type="button"
        aria-label={`Ações de ${entry.foodName}`}
        aria-expanded={revealed}
        onClick={onToggleReveal}
        className={cn(
          'grid h-11 w-6 shrink-0 place-items-center rounded-md text-text-muted outline-none focus-visible:ring-3 focus-visible:ring-ring',
          revealed ? 'hidden' : 'lg:group-hover:hidden lg:group-focus-within:sr-only',
        )}
      >
        <GripVertical aria-hidden="true" className="size-4" />
      </button>

      <div
        className={cn(
          'shrink-0 items-center gap-2',
          revealed ? 'flex' : 'hidden lg:group-hover:flex lg:group-focus-within:flex',
        )}
      >
        {provisional ? (
          <button
            type="button"
            disabled
            aria-label={`Editar ${entry.foodName} (indisponível)`}
            className="grid size-11 place-items-center rounded-xl border border-transparent bg-border text-text opacity-50 outline-none disabled:pointer-events-none"
          >
            <Pencil aria-hidden="true" className="size-4" />
          </button>
        ) : (
          <Link
            to={`/registro/${entry.id}?d=${date}`}
            aria-label={`Editar ${entry.foodName}`}
            className="grid size-11 place-items-center rounded-xl border border-transparent bg-border text-text outline-none transition-transform hover:scale-95 focus-visible:ring-3 focus-visible:ring-ring"
          >
            <Pencil aria-hidden="true" className="size-4" />
          </Link>
        )}

        <button
          id={entryRemoveId(entry.id)}
          type="button"
          disabled={!writable || provisional}
          aria-label={`Excluir ${entry.foodName}, ${formatGrams(entry.grams)}`}
          onClick={() => onRemove(entry)}
          className="grid size-11 place-items-center rounded-xl border border-danger bg-danger/10 text-danger-text outline-none transition-transform hover:scale-95 focus-visible:ring-3 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50"
        >
          <Trash2 aria-hidden="true" className="size-4" />
        </button>
      </div>
    </li>
  );
};
