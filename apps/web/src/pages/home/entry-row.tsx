import type { Entry } from '@vega/domain';
import { GripVertical, Pencil, Trash2 } from 'lucide-react';
import { useRef, useState, type TouchEvent } from 'react';
import { Link } from 'react-router';
import { formatGrams, formatKcalNumber } from '~/lib/format';
import { cn } from '~/lib/utils';

/** Largura padrão da gaveta de ações (padding 8 + 2 botões de 44 + gap 8 = 104 px). */
const ACTIONS_WIDTH = 104;
/** Deslocamento mínimo horizontal (px) para fallback de gesto de swipe quando não há scroll nativo. */
const SWIPE_THRESHOLD = 30;

/** Id provisório de um lote otimista (`<batchId>:<i>`): ainda não existe na API. */
export const isProvisional = (id: string): boolean => id.includes(':');

export const entryRemoveId = (entryId: string): string => `remover-${entryId}`;

type EntryRowProps = {
  entry: Entry;
  date: string;
  /** Sem conexão ou com registro provisório: sem remover; provisório também não edita. */
  writable: boolean;
  onRemove: (entry: Entry) => void;
};

export const EntryRow = ({ entry, date, writable, onRemove }: EntryRowProps) => {
  const provisional = isProvisional(entry.id);
  const [revealed, setRevealed] = useState(false);
  const rowRef = useRef<HTMLLIElement>(null);
  const actionsRef = useRef<HTMLDivElement>(null);
  const programmaticTargetRef = useRef<boolean | null>(null);
  const touchStartRef = useRef<{ x: number; y: number; scrollLeft: number } | null>(null);

  const scrollToState = (next: boolean) => {
    setRevealed(next);
    const row = rowRef.current;
    if (!row) return;
    const target = next ? actionsRef.current?.offsetWidth || ACTIONS_WIDTH : 0;
    if (Math.abs(row.scrollLeft - target) <= 1) {
      programmaticTargetRef.current = null;
      return;
    }
    if (typeof row.scrollTo === 'function') {
      // Ignora frames intermediários do smooth scroll antes de cruzar metade da gaveta.
      programmaticTargetRef.current = next;
      row.scrollTo({ left: target, behavior: 'smooth' });
    } else {
      programmaticTargetRef.current = null;
      row.scrollLeft = target;
    }
  };

  const handleScroll = () => {
    const row = rowRef.current;
    if (!row) return;
    const width = actionsRef.current?.offsetWidth || ACTIONS_WIDTH;
    const next = row.scrollLeft >= width / 2;
    if (programmaticTargetRef.current !== null) {
      if (next === programmaticTargetRef.current) {
        programmaticTargetRef.current = null;
      }
      return;
    }
    setRevealed(next);
  };

  const handleTouchStart = (event: TouchEvent<HTMLLIElement>) => {
    programmaticTargetRef.current = null;
    const touch = event.touches[0];
    if (!touch || !rowRef.current) return;
    touchStartRef.current = {
      x: touch.clientX,
      y: touch.clientY,
      scrollLeft: rowRef.current.scrollLeft,
    };
  };

  const handleTouchEnd = (event: TouchEvent<HTMLLIElement>) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    const touch = event.changedTouches[0];
    const row = rowRef.current;
    if (!start || !touch || !row) return;
    // Se o scroll nativo já deslocou a gaveta, deixa o scroll-snap concluir sem interferir.
    if (row.scrollLeft !== start.scrollLeft) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) < SWIPE_THRESHOLD || Math.abs(dx) <= Math.abs(dy)) return;
    scrollToState(dx < 0);
  };

  return (
    <li
      ref={rowRef}
      onScroll={handleScroll}
      onPointerDown={() => {
        programmaticTargetRef.current = null;
      }}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={() => {
        touchStartRef.current = null;
      }}
      className="group flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain border-t border-border [scrollbar-width:none] [&::-webkit-scrollbar]:hidden lg:snap-none lg:overflow-visible"
    >
      <div className="flex w-full shrink-0 snap-start items-center gap-4 py-3 lg:w-auto lg:min-w-0 lg:flex-1">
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
          onClick={() => scrollToState(!revealed)}
          className={cn(
            'grid h-11 w-6 shrink-0 place-items-center rounded-md text-text-muted outline-none focus-visible:ring-3 focus-visible:ring-ring lg:group-hover:hidden lg:group-focus-within:sr-only',
            revealed && 'lg:hidden',
          )}
        >
          <GripVertical aria-hidden="true" className="size-4" />
        </button>
      </div>

      <div
        ref={actionsRef}
        className={cn(
          'flex shrink-0 snap-end items-center gap-2 py-3 pl-2 lg:py-0 lg:pl-4',
          revealed ? 'lg:flex' : 'lg:hidden lg:group-hover:flex lg:group-focus-within:flex',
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
            onClick={() => scrollToState(false)}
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
