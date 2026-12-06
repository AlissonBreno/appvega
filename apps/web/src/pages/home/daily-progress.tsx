import type { Macros } from '@vega/domain';
import { formatGrams, formatKcal, formatKcalNumber } from '~/lib/format';

type Props = { totals: Macros; goals: Macros };

const RADIUS = 54;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

const MACROS = [
  { key: 'carbG', emoji: '🍞', label: 'Carb', stroke: 'stroke-carb', fill: 'bg-carb' },
  { key: 'proteinG', emoji: '🍗', label: 'Prot', stroke: 'stroke-protein', fill: 'bg-protein' },
  { key: 'fatG', emoji: '🥑', label: 'Gord', stroke: 'stroke-fat', fill: 'bg-fat' },
] as const;

const macroPercent = (consumed: number, goal: number): number =>
  goal > 0 ? Math.min(100, Math.max(0, (consumed / goal) * 100)) : 0;

/** Frações das três fatias do anel (carbo, proteína, gordura) comprimidas para caber no círculo. */
const computeArcs = (totals: Macros, goals: Macros): number[] => {
  const goalSum = goals.carbG + goals.proteinG + goals.fatG;
  if (goalSum <= 0) return [0, 0, 0];

  const raw = MACROS.map(({ key }) => Math.max(totals[key], 0) / goalSum);
  const sum = raw.reduce((acc, value) => acc + value, 0);
  const scale = sum > 1 ? 1 / sum : 1;
  return raw.map((value) => value * scale);
};

/** Cartão de meta diária: anel de três cores com kcal no centro e três colunas de macros. */
export const DailyProgress = ({ totals, goals }: Props) => {
  const arcs = computeArcs(totals, goals);

  return (
    <section
      aria-labelledby="progresso-titulo"
      className="-mx-4 flex flex-col gap-6 rounded-none bg-surface p-6 lg:mx-0 lg:w-[480px] lg:shrink-0 lg:rounded-2xl"
    >
      <div className="flex items-center gap-4">
        <div className="relative size-32 shrink-0">
          <svg
            width="128"
            height="128"
            viewBox="0 0 128 128"
            className="size-full"
            aria-hidden="true"
          >
            <circle
              cx="64"
              cy="64"
              r={RADIUS}
              fill="none"
              strokeWidth="8"
              className="stroke-border"
            />
            {MACROS.map(({ key, stroke }, index) => {
              const fraction = arcs[index] ?? 0;
              if (fraction <= 0) return null;
              const start = arcs.slice(0, index).reduce((acc, value) => acc + value, 0);
              return (
                <circle
                  key={key}
                  cx="64"
                  cy="64"
                  r={RADIUS}
                  fill="none"
                  strokeWidth="8"
                  strokeLinecap="round"
                  className={stroke}
                  strokeDasharray={`${fraction * CIRCUMFERENCE} ${CIRCUMFERENCE}`}
                  strokeDashoffset={-start * CIRCUMFERENCE}
                  transform="rotate(90 64 64)"
                />
              );
            })}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-[32px] leading-[37px] font-bold text-text">
              {formatKcalNumber(totals.kcal)}
            </span>
            <span className="text-sm leading-[21px] text-text-muted">kcal</span>
          </div>
        </div>
        <div>
          <h2 id="progresso-titulo" className="text-2xl leading-8 font-bold text-text">
            Meta diária
          </h2>
          <p className="text-sm leading-[21px] text-text-muted">{formatKcal(goals.kcal)}</p>
        </div>
      </div>

      <div className="flex gap-4">
        {MACROS.map(({ key, emoji, label, fill }) => {
          const grams = totals[key];
          const goal = goals[key];
          return (
            <div key={key} className="flex min-w-0 flex-1 flex-col gap-2">
              <div className="flex items-center gap-2">
                <span aria-hidden="true">{emoji}</span>
                <span className="text-base leading-[21px] font-bold text-text">
                  {formatGrams(grams)}
                </span>
              </div>
              <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-border">
                <div
                  className={`h-full rounded-full ${fill} motion-safe:transition-[width] motion-safe:duration-500`}
                  style={{ width: `${macroPercent(grams, goal)}%` }}
                />
              </div>
              <span className="text-xs leading-[17px] text-text-muted">
                {label} / {formatGrams(goal)}
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
};
