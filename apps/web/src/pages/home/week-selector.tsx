import type { DayProgress } from '@vega/domain';
import { Link } from 'react-router';
import { DAY_PROGRESS_LABEL, DayProgressMark } from '~/components/shared/day-progress-mark';
import { cn } from '~/lib/utils';
import { dayHref, longDate, weekDaysAround, weekdayInitial } from './dates';

type WeekSelectorProps = {
  date: string;
  progressByDay?: Readonly<Record<string, DayProgress>>;
};

/** Sete pílulas centradas no dia selecionado (três antes e três depois), como no protótipo. */
export const WeekSelector = ({ date, progressByDay }: WeekSelectorProps) => (
  <nav aria-label="Semana">
    <ul className="flex w-full items-center justify-between gap-2 lg:justify-center lg:gap-[60px]">
      {weekDaysAround(date).map((day) => {
        const selected = day === date;
        const progress: DayProgress = progressByDay?.[day] ?? 'none';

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
                  por extenso e o progresso, só para leitor de tela (WCAG 2.5.3, rótulo no nome). */}
              <span className="block text-center text-[11px] leading-[1.1] font-medium">
                {weekdayInitial(day)}
              </span>
              <strong className="block text-center text-sm leading-[1.1] font-semibold">
                {day.slice(8)}
              </strong>
              <DayProgressMark progress={progress} />
              <span className="sr-only">
                , {longDate(day)}
                {progress !== 'none' ? `, ${DAY_PROGRESS_LABEL[progress]}` : null}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  </nav>
);
