import type { Me } from '@vega/domain';
import { formatDay, formatKcal, formatKg } from '~/lib/format';

type ProfileSummaryProps = {
  me: Me;
  /** Meta de kcal em vigor hoje; `undefined` enquanto carrega. */
  kcalGoal: number | undefined;
};

/** Resumo do Perfil: nome, peso mais recente e meta de kcal. */
export function ProfileSummary({ me, kcalGoal }: ProfileSummaryProps) {
  const weight = me.latestWeight;
  return (
    <div className="flex flex-col gap-3">
      <div>
        <p className="text-xl font-semibold text-text">{me.name}</p>
        <p className="text-sm text-text-muted">{me.email}</p>
      </div>
      <dl className="grid grid-cols-2 gap-3">
        <div className="rounded-lg bg-surface-nested/60 p-3">
          <dt className="text-sm text-text-muted">Peso atual</dt>
          <dd className="text-lg font-semibold text-text tabular-nums">
            {weight ? formatKg(weight.weightKg) : 'Sem registro'}
          </dd>
          {weight ? (
            <dd className="text-xs text-text-muted">em {formatDay(weight.date)}</dd>
          ) : null}
        </div>
        <div className="rounded-lg bg-surface-nested/60 p-3">
          <dt className="text-sm text-text-muted">Meta diária</dt>
          <dd className="text-lg font-semibold text-text tabular-nums">
            {kcalGoal === undefined ? '—' : formatKcal(kcalGoal)}
          </dd>
        </div>
      </dl>
    </div>
  );
}
