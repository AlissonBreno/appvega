import { Minus, Plus } from 'lucide-react';
import { useId } from 'react';
import { cn } from '~/lib/utils';
import { gramsPerKg, legendKcal, stepGoal, type GoalField } from './goal-draft';

const ACCENT = {
  secondary: 'text-secondary',
  carb: 'text-carb',
  protein: 'text-protein',
  fat: 'text-fat',
} as const;

type GoalRowProps = {
  emoji: string;
  label: string;
  field: GoalField;
  value: string;
  unit: 'kcal' | 'g';
  accent: keyof typeof ACCENT;
  step: number;
  weightKg: number | null;
  disabled: boolean;
  error?: string;
  onChange: (value: string) => void;
};

const stepButtonClass =
  'flex size-11 shrink-0 items-center justify-center rounded-xl border border-border bg-border text-text transition-colors hover:bg-surface-nested disabled:opacity-50';

/** Uma meta: emoji, legenda (`g/kg` e kcal) e o valor entre − e +. */
export const GoalRow = ({
  emoji,
  label,
  field,
  value,
  unit,
  accent,
  step,
  weightKg,
  disabled,
  error,
  onChange,
}: GoalRowProps) => {
  const errorId = useId();
  const perKg = unit === 'g' ? gramsPerKg(value, weightKg) : null;
  const kcal = legendKcal(value, field);
  const primary = unit === 'kcal' ? `${value} kcal` : perKg === null ? null : `${perKg} g/kg`;

  return (
    <div className="flex flex-col gap-2 py-3">
      <div className="flex items-center gap-2">
        <span aria-hidden="true" className="text-lg leading-[22px]">
          {emoji}
        </span>
        <span className="flex-1 text-base leading-[21px] text-text">{label}</span>
        <span className="flex items-center gap-1 text-base leading-[21px]">
          {primary !== null ? (
            <span className={cn('font-medium', ACCENT[accent])}>{primary}</span>
          ) : null}
          {kcal !== null ? <span className="font-normal text-text-muted">({kcal}kcal)</span> : null}
        </span>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          className={stepButtonClass}
          aria-label={`Diminuir ${label}`}
          disabled={disabled}
          onClick={() => onChange(stepGoal(value, -step))}
        >
          <Minus aria-hidden="true" className="size-3.5" />
        </button>
        <input
          aria-label={label}
          inputMode="decimal"
          autoComplete="off"
          value={value}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          onChange={(event) => onChange(event.target.value)}
          className="h-11 min-w-0 flex-1 rounded-xl border border-border bg-background text-center text-base font-medium text-text tabular-nums outline-none focus:border-primary disabled:opacity-50"
        />
        <button
          type="button"
          className={stepButtonClass}
          aria-label={`Aumentar ${label}`}
          disabled={disabled}
          onClick={() => onChange(stepGoal(value, step))}
        >
          <Plus aria-hidden="true" className="size-3.5" />
        </button>
      </div>
      {error ? (
        <p id={errorId} className="text-sm text-danger-text">
          {error}
        </p>
      ) : null}
    </div>
  );
};
