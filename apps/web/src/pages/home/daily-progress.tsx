import type { Macros } from '@vega/domain';
import { formatGrams, formatKcal, formatPercent } from '~/lib/format';

type Props = { totals: Macros; goals: Macros };

const RADIUS = 44;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

const percentOf = (value: number, goal: number): number => (goal > 0 ? (value / goal) * 100 : 0);

const MACROS = [
  { key: 'carbG', label: 'Carboidratos', color: 'bg-carb' },
  { key: 'proteinG', label: 'Proteínas', color: 'bg-protein' },
  { key: 'fatG', label: 'Gorduras', color: 'bg-fat' },
] as const;

/** Anel de calorias e três barras de macros; os números sempre aparecem em texto. */
export function DailyProgress({ totals, goals }: Props) {
  const kcalPercent = percentOf(totals.kcal, goals.kcal);
  const filled = Math.min(kcalPercent, 100);
  return (
    <section aria-labelledby="progresso-titulo" className="rounded-xl bg-surface p-4 ring-1 ring-foreground/10">
      <h2 id="progresso-titulo" className="sr-only">
        Progresso do dia
      </h2>
      <div className="flex items-center gap-4">
        <div className="relative size-28 shrink-0">
          <svg viewBox="0 0 100 100" className="size-full -rotate-90" aria-hidden="true">
            <circle cx="50" cy="50" r={RADIUS} fill="none" strokeWidth="9" className="stroke-surface-nested" />
            <circle
              cx="50"
              cy="50"
              r={RADIUS}
              fill="none"
              strokeWidth="9"
              strokeLinecap="round"
              className="stroke-primary motion-safe:transition-[stroke-dashoffset] motion-safe:duration-500"
              strokeDasharray={CIRCUMFERENCE}
              strokeDashoffset={CIRCUMFERENCE * (1 - filled / 100)}
            />
          </svg>
          <span className="absolute inset-0 flex items-center justify-center text-lg font-bold text-text">
            {formatPercent(kcalPercent)}
          </span>
        </div>
        <p className="flex flex-col text-sm text-text-muted">
          <span>Consumido</span>
          <span className="text-xl font-bold text-text">{formatKcal(totals.kcal)}</span>
          <span>Meta</span>
          <span className="font-semibold text-text">{formatKcal(goals.kcal)}</span>
        </p>
      </div>
      <ul className="mt-4 flex flex-col gap-3">
        {MACROS.map(({ key, label, color }) => {
          const percent = Math.min(percentOf(totals[key], goals[key]), 100);
          return (
            <li key={key}>
              <p className="flex justify-between gap-2 text-sm">
                <span className="font-medium text-text">{label}</span>
                <span className="text-text-muted">
                  {formatGrams(totals[key])} de {formatGrams(goals[key])}
                </span>
              </p>
              <div aria-hidden="true" className="mt-1 h-2 overflow-hidden rounded-full bg-surface-nested">
                <div
                  className={`h-full rounded-full ${color} motion-safe:transition-[width] motion-safe:duration-500`}
                  style={{ width: `${percent}%` }}
                />
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
