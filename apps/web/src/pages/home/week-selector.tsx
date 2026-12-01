import { addDays, weekOf } from '@vega/domain';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Link } from 'react-router';
import { buttonVariants } from '~/components/ui/shadcn/button';
import { cn } from '~/lib/utils';
import { dayHref, longDate, shortWeekday } from './dates';

/** Sete dias da semana (segunda a domingo) do dia selecionado, com troca de semana. */
export function WeekSelector({ date, today }: { date: string; today: string }) {
  return (
    <nav aria-label="Semana" className="flex items-center gap-1">
      <Link
        to={dayHref(addDays(date, -7))}
        aria-label="Semana anterior"
        className={buttonVariants({ variant: 'ghost', size: 'icon' })}
      >
        <ChevronLeft aria-hidden="true" />
      </Link>
      <ul className="grid min-w-0 flex-1 grid-cols-7 gap-1">
        {weekOf(date).map((day) => {
          const selected = day === date;
          return (
            <li key={day} className="min-w-0">
              <Link
                to={dayHref(day)}
                aria-current={selected ? 'date' : undefined}
                className={cn(
                  'flex min-h-11 flex-col items-center justify-center rounded-lg px-1 py-1 text-xs outline-none focus-visible:ring-3 focus-visible:ring-ring',
                  selected
                    ? 'bg-primary font-semibold text-primary-foreground'
                    : 'bg-surface-nested text-text',
                  day === today && !selected && 'ring-1 ring-primary-text',
                )}
              >
                {/* O nome acessível começa pelo texto visível ("seg. 30") e completa com a data
                    por extenso, só para leitor de tela (WCAG 2.5.3, rótulo no nome). */}
                <span>{shortWeekday(day)}</span>
                <span className="text-sm font-medium">{Number(day.slice(8))}</span>
                {day === today ? (
                  <span className="text-[10px] leading-none font-semibold uppercase">hoje</span>
                ) : null}
                <span className="sr-only">, {longDate(day)}</span>
              </Link>
            </li>
          );
        })}
      </ul>
      <Link
        to={dayHref(addDays(date, 7))}
        aria-label="Próxima semana"
        className={buttonVariants({ variant: 'ghost', size: 'icon' })}
      >
        <ChevronRight aria-hidden="true" />
      </Link>
    </nav>
  );
}
