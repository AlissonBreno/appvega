import { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { dayProgress, type DayProgress } from '@vega/domain';
import { Calendar, ChevronDown, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { monthMarksRange, useDayMarks } from '~/api/diary';
import { DAY_PROGRESS_LABEL, DayProgressMark } from '~/components/shared/day-progress-mark';
import { Button } from '~/components/ui/shadcn/button';
import { Dialog, DialogContent, DialogTitle } from '~/components/ui/shadcn/dialog';
import { Sheet, SheetContent, SheetTitle } from '~/components/ui/shadcn/sheet';
import { useDesktop } from '~/hooks/use-desktop';
import { cn } from '~/lib/utils';
import { dayHref, longDate, monthGridDays, monthYearLabel, shiftMonth } from './dates';

const WEEKDAY_INITIALS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'] as const;

type MonthCalendarBodyProps = {
  date: string;
  today: string;
  openDayProgress?: DayProgress;
  desktop: boolean;
  onClose: () => void;
  onSelectDay: (day: string) => void;
};

/** Conteúdo do calendário: só é montado com a superfície aberta (`viewMonth` reinicia a cada abertura). */
const MonthCalendarBody = ({
  date,
  today,
  openDayProgress,
  desktop,
  onClose,
  onSelectDay,
}: MonthCalendarBodyProps) => {
  const [viewMonth, setViewMonth] = useState(() => date.slice(0, 7));
  const { from, to } = monthMarksRange(`${viewMonth}-01`);
  const { data: marks } = useDayMarks(from, to);
  const cells = useMemo(() => monthGridDays(viewMonth), [viewMonth]);

  const progressByDay: Record<string, DayProgress> = {};
  if (marks) {
    for (const mark of marks) {
      progressByDay[mark.date] = dayProgress({
        kcal: mark.kcal,
        goalKcal: mark.goalKcal,
        hasEntries: true,
      });
    }
  }
  if (openDayProgress !== undefined) {
    progressByDay[date] = openDayProgress;
  }

  const Title = desktop ? DialogTitle : SheetTitle;

  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <Title className="text-text text-base font-bold">{monthYearLabel(viewMonth)}</Title>
        <div className="-my-1 flex items-center">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Mês anterior"
            onClick={() => setViewMonth((m) => shiftMonth(m, -1))}
          >
            <ChevronLeft aria-hidden="true" className="size-5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Próximo mês"
            onClick={() => setViewMonth((m) => shiftMonth(m, 1))}
          >
            <ChevronRight aria-hidden="true" className="size-5" />
          </Button>
          <Button type="button" variant="ghost" size="icon" aria-label="Fechar" onClick={onClose}>
            <X aria-hidden="true" className="size-5" />
          </Button>
        </div>
      </div>

      <div
        aria-hidden="true"
        className="text-text-muted grid grid-cols-7 gap-1 text-center text-xs font-medium"
      >
        {WEEKDAY_INITIALS.map((initial, index) => (
          <span key={index}>{initial}</span>
        ))}
      </div>

      <div className="grid min-h-[284px] grid-cols-7 content-start gap-1">
        {cells.map((cell) => {
          const selected = cell.day === date;
          const isToday = cell.day === today;
          const progress = progressByDay[cell.day] ?? 'none';

          return (
            <button
              key={cell.day}
              type="button"
              onClick={() => onSelectDay(cell.day)}
              aria-current={selected ? 'date' : undefined}
              className={cn(
                'hover:bg-surface-nested/60 focus-visible:ring-ring flex h-11 w-full flex-col items-center justify-center gap-0.5 rounded-xl border border-transparent text-xs outline-none transition-colors focus-visible:ring-3',
                selected && 'border-border bg-surface-nested text-text font-semibold',
                isToday && !selected && 'border-primary-text/40 text-primary-text font-bold',
                !cell.inMonth && !selected && !isToday && 'text-text-muted',
                cell.inMonth && !selected && !isToday && 'text-text font-medium',
              )}
            >
              <span className="leading-none">{cell.dayNumber}</span>
              <DayProgressMark progress={progress} />
              <span className="sr-only">
                , {cell.longLabel}
                {progress !== 'none' ? `, ${DAY_PROGRESS_LABEL[progress]}` : null}
              </span>
            </button>
          );
        })}
      </div>

      <div className="border-border flex items-center justify-between gap-2 border-t pt-3">
        <div className="text-text-muted flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
          <span className="inline-flex items-center gap-1.5">
            <DayProgressMark progress="on_track" />
            Perto da meta
          </span>
          <span className="inline-flex items-center gap-1.5">
            <DayProgressMark progress="in_progress" />
            Em progresso
          </span>
        </div>
        {date !== today || viewMonth !== today.slice(0, 7) ? (
          <Button
            type="button"
            variant="outline"
            className="px-3"
            onClick={() => onSelectDay(today)}
          >
            Hoje
          </Button>
        ) : null}
      </div>
    </>
  );
};

export type DateCalendarTriggerProps = {
  date: string;
  today: string;
  /** Progresso do dia aberto derivado do `Day` em cache; `undefined` enquanto carrega. */
  openDayProgress?: DayProgress;
};

/** Data do dia aberto como gatilho do calendário mensal (bottom sheet no mobile, diálogo no desktop). */
export const DateCalendarTrigger = ({ date, today, openDayProgress }: DateCalendarTriggerProps) => {
  const [open, setOpen] = useState(false);
  const desktop = useDesktop();
  const navigate = useNavigate();

  const handleSelectDay = (day: string) => {
    setOpen(false);
    void navigate(dayHref(day));
  };

  const triggerRef = useRef<HTMLButtonElement>(null);

  const body = (
    <MonthCalendarBody
      date={date}
      today={today}
      openDayProgress={openDayProgress}
      desktop={desktop}
      onClose={() => setOpen(false)}
      onSelectDay={handleSelectDay}
    />
  );

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
        className="text-text-muted hover:text-text focus-visible:ring-ring -my-2.5 inline-flex min-h-11 items-center gap-1.5 rounded-lg text-sm leading-[21px] outline-none transition-colors focus-visible:ring-3"
      >
        <Calendar aria-hidden="true" className="size-4 shrink-0" />
        <span>{longDate(date)}</span>
        <ChevronDown aria-hidden="true" className="size-4 shrink-0" />
        <span className="sr-only">, abrir calendário</span>
      </button>

      {desktop ? (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent
            showCloseButton={false}
            finalFocus={triggerRef}
            className="border-border bg-surface rounded-xl border p-4 ring-0 sm:max-w-sm"
          >
            {body}
          </DialogContent>
        </Dialog>
      ) : (
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetContent
            side="bottom"
            showCloseButton={false}
            finalFocus={triggerRef}
            className="border-border bg-surface max-h-[100dvh] overflow-y-auto rounded-t-2xl p-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
          >
            {body}
          </SheetContent>
        </Sheet>
      )}
    </>
  );
};
