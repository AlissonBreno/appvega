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
                aria-label={`${longDate(day)}${day === today ? ' (hoje)' : ''}`}
                className={cn(
                  'flex min-h-11 flex-col items-center justify-center rounded-lg px-1 py-1 text-xs outline-none focus-visible:ring-3 focus-visible:ring-ring',
                  selected
                    ? 'bg-primary font-semibold text-primary-foreground'
                    : 'bg-surface-nested text-text',
                  day === today && !selected && 'ring-1 ring-primary-text',
                )}
              >
                <span aria-hidden="true">{shortWeekday(day)}</span>
                <span aria-hidden="true" className="text-sm font-medium">
                  {Number(day.slice(8))}
                </span>
                {day === today ? (
                  <span aria-hidden="true" className="text-[10px] leading-none font-semibold uppercase">
                    hoje
                  </span>
                ) : null}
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
