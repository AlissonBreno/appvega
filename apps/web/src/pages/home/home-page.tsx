import { usePrefetchQuery } from '@tanstack/react-query';
import { addDays, todayLocal } from '@vega/domain';
import { HeartPulse } from 'lucide-react';
import { useOutlet, useSearchParams } from 'react-router';
import { dayQuery, useDay, useDeleteEntry } from '~/api/diary';
import { ScreenHeader } from '~/components/shared/screen-header';
import { Button } from '~/components/ui/shadcn/button';
import { useDesktop } from '~/hooks/use-desktop';
import { useOnline } from '~/hooks/use-online';
import { DailyProgress } from './daily-progress';
import { isIsoDay, longDate } from './dates';
import { MealCard } from './meal-card';
import { WeekSelector } from './week-selector';

export function Component() {
  const today = todayLocal();
  const [params] = useSearchParams();
  const requested = params.get('d');
  const date = requested && isIsoDay(requested) ? requested : today;

  const online = useOnline();
  // O fluxo da refeição (/refeicao/:mealId/...) é rota filha do Início: abre sobre esta tela
  // (diálogo no desktop, tela cheia no celular). No celular a Home fica inerte por baixo.
  const flow = useOutlet();
  const desktop = useDesktop();
  const covered = flow !== null && !desktop;
  const { data, isPending, isError, refetch } = useDay(date);
  const remove = useDeleteEntry(date);
  // Ontem e amanhã ficam prontos para a troca de dia.
  usePrefetchQuery(dayQuery(addDays(date, -1)));
  usePrefetchQuery(dayQuery(addDays(date, 1)));

  const meals = data?.meals.filter((meal) => !meal.archived || meal.entries.length > 0) ?? [];

  return (
    <>
      <div inert={covered}>
        <ScreenHeader icon={HeartPulse} title="VEGA" subtitle={longDate(date)} />
        <div className="mx-auto flex max-w-2xl flex-col gap-4">
          <WeekSelector date={date} today={today} />
          {data ? (
            <>
              <DailyProgress totals={data.totals} goals={data.goals} />
              {remove.isError ? (
                <p role="alert" className="text-sm text-danger-text">
                  Não foi possível remover o alimento. Tente de novo.
                </p>
              ) : null}
              {meals.map((meal) => (
                <MealCard
                  key={meal.id}
                  meal={meal}
                  date={date}
                  online={online}
                  onRemove={(entryId) => remove.mutate(entryId)}
                />
              ))}
            </>
          ) : isPending ? (
            <p role="status" className="text-text-muted">
              Carregando o dia…
            </p>
          ) : isError ? (
            <div role="alert" className="flex flex-col items-start gap-2">
              <p className="text-danger-text">Não foi possível carregar o dia.</p>
              <Button type="button" variant="outline" onClick={() => void refetch()}>
                Tentar de novo
              </Button>
            </div>
          ) : null}
        </div>
      </div>
      {flow}
    </>
  );
}
