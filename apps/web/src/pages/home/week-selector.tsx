import { Link } from 'react-router';
import { cn } from '~/lib/utils';
import { dayHref, longDate, weekDaysAround, weekdayInitial } from './dates';

type WeekSelectorProps = {
  date: string;
  today: string;
  /** Verdadeiro quando o dia carregado é hoje e atingiu a meta diária de calorias. */
  todayGoalMet?: boolean;
};

/** Sete pílulas centradas no dia selecionado (três antes e três depois), como no protótipo. */
export const WeekSelector = ({ date, today, todayGoalMet = false }: WeekSelectorProps) => (
  <nav aria-label="Semana">
    <ul className="flex w-full items-center justify-between gap-2 lg:justify-center lg:gap-[60px]">
      {weekDaysAround(date).map((day) => {
        const selected = day === date;
        const isToday = day === today;

        return (
          <li key={day} className="shrink-0">
            <Link
              to={dayHref(day)}
              aria-current={selected ? 'date' : undefined}
              className={cn(
                'flex h-16 w-11 flex-col items-center justify-center gap-0.5 rounded-full border border-transparent text-text-muted outline-none focus-visible:ring-3 focus-visible:ring-ring',
                selected && 'border-border bg-surface text-text',
              )}
            >
              {/* O nome acessível começa pelo texto visível ("S 30") e completa com a data
                  por extenso, só para leitor de tela (WCAG 2.5.3, rótulo no nome). */}
              <span className="block text-center text-[11px] leading-[1.1] font-medium">
                {weekdayInitial(day)}
              </span>
              <strong className="block text-center text-sm leading-[1.1] font-semibold">
                {day.slice(8)}
              </strong>
              {isToday && todayGoalMet ? (
                <span
                  aria-hidden="true"
                  className="block text-center text-[11px] leading-[1.1] font-medium"
                >
                  ✓
                </span>
              ) : null}
              <span className="sr-only">, {longDate(day)}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  </nav>
);
