import type { DayProgress } from '@vega/domain';
import { Check } from 'lucide-react';
import { cn } from '~/lib/utils';

export const DAY_PROGRESS_LABEL: Record<Exclude<DayProgress, 'none'>, string> = {
  on_track: 'perto da meta',
  in_progress: 'em progresso',
};

type DayProgressMarkProps = {
  progress: DayProgress;
  className?: string;
};

/**
 * Indicador visual de progresso do dia (reutilizado pela faixa da semana e pelo calendário).
 * Decorativo (`aria-hidden`): o rótulo acessível vai no link/botão pai via `DAY_PROGRESS_LABEL`.
 */
export const DayProgressMark = ({ progress, className }: DayProgressMarkProps) => {
  if (progress === 'none') return null;

  return (
    <span
      aria-hidden="true"
      data-day-progress={progress}
      className={cn('flex h-3 items-center justify-center', className)}
    >
      {progress === 'on_track' ? (
        <Check className="size-3 text-primary-text" strokeWidth={3} />
      ) : (
        <span className="size-2 rounded-full bg-fat" />
      )}
    </span>
  );
};
