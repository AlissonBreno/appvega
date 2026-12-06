import { usePrefetchQuery } from '@tanstack/react-query';
import { addDays, dayProgress, todayLocal, type DayProgress } from '@vega/domain';
import { useState } from 'react';
import { useOutlet, useSearchParams } from 'react-router';
import { dayQuery, monthMarksRange, useDay, useDayMarks, useDeleteEntry } from '~/api/diary';
import { ScreenHeader } from '~/components/shared/screen-header';
import { Button } from '~/components/ui/shadcn/button';
import { useDesktop } from '~/hooks/use-desktop';
import { useOnline } from '~/hooks/use-online';
import { DailyProgress } from './daily-progress';
import { isIsoDay } from './dates';
import { MealCard } from './meal-card';
import { DateCalendarTrigger } from './month-calendar';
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
  const marksRange = monthMarksRange(date);
  const { data: marks } = useDayMarks(marksRange.from, marksRange.to);
  const remove = useDeleteEntry(date);
  const [openMealId, setOpenMealId] = useState<string | null>(null);
  // Ontem e amanhã ficam prontos para a troca de dia.
  usePrefetchQuery(dayQuery(addDays(date, -1)));
  usePrefetchQuery(dayQuery(addDays(date, 1)));

  const meals = data?.meals.filter((meal) => !meal.archived || meal.entries.length > 0) ?? [];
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
  const openDayProgress: DayProgress | undefined = data
    ? dayProgress({
        kcal: data.totals.kcal,
        goalKcal: data.goals.kcal,
        hasEntries: data.meals.some((meal) => meal.entries.length > 0),
      })
    : undefined;
  if (openDayProgress !== undefined) {
    progressByDay[date] = openDayProgress;
  }

  return (
    <>
      <div inert={covered}>
        <ScreenHeader
          icon="heart-rate"
          title="VEGA"
          subtitle={
            <DateCalendarTrigger date={date} today={today} openDayProgress={openDayProgress} />
          }
          align="wide"
        />
        {/* Compensa o padding do AppShell (p-4 pb-28 / lg:pb-4) e o mb-4 do ScreenHeader:
            fica 32px em cima, 16px nas laterais e 128px embaixo no celular; 150px nas laterais e 32px embaixo no desktop. */}
        <div className="-mx-4 -mt-4 flex flex-col gap-6 px-4 pt-8 pb-4 lg:px-[150px]">
          <WeekSelector date={date} progressByDay={progressByDay} />
          {data ? (
            <div className="flex flex-col gap-8 lg:flex-row lg:items-start">
              <DailyProgress totals={data.totals} goals={data.goals} />
              <section
                aria-labelledby="refeicoes-titulo"
                className="flex min-w-0 flex-1 flex-col gap-4"
              >
                <h2
                  id="refeicoes-titulo"
                  className="text-2xl leading-[21px] font-bold text-text"
                >
                  Registro de Refeições
                </h2>
                {remove.isError ? (
                  <p role="alert" className="text-sm text-danger-text">
                    Não foi possível remover o alimento. Tente de novo.
                  </p>
                ) : null}
                {meals.map((meal) => (
                  <MealCard
                    key={meal.id}
                    meal={meal}
                    goals={data.goals}
                    date={date}
                    online={online}
                    open={openMealId === meal.id}
                    onToggle={() =>
                      setOpenMealId((current) => (current === meal.id ? null : meal.id))
                    }
                    onRemove={(entryId) => remove.mutate(entryId)}
                  />
                ))}
              </section>
            </div>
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
