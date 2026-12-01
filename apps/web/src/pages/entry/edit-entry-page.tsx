import { scalePer100, todayLocal, type Entry } from '@vega/domain';
import { useId, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { ApiRequestError, NetworkError } from '~/api/client';
import { useDay, useUpdateEntry } from '~/api/diary';
import { Button, buttonVariants } from '~/components/ui/shadcn/button';
import { useOnline } from '~/hooks/use-online';
import { formatGrams, formatKcal, formatKcalPrecise } from '~/lib/format';
import { dayHref, isIsoDay, longDate } from '~/pages/home/dates';
import { PortionInput, parsePortion, portionText } from '~/pages/meal-flow/portion-input';

const DASH = '—';

function saveErrorMessage(error: unknown): string {
  if (error instanceof NetworkError) return 'Sem conexão. Tente de novo.';
  if (error instanceof ApiRequestError && error.status === 404) {
    return 'Este registro não existe mais.';
  }
  return 'Não foi possível salvar. Tente de novo.';
}

/** Prévia da porção com o `per100` congelado no registro (nunca o alimento como está hoje). */
function EntryPortion({ entry, date }: { entry: Entry; date: string }) {
  const navigate = useNavigate();
  const online = useOnline();
  const update = useUpdateEntry(date);
  const previewId = useId();
  const [text, setText] = useState(() => portionText(entry.grams));
  const grams = parsePortion(text);
  const macros = grams === null ? null : scalePer100(entry.per100, grams);
  const rows = [
    ['Calorias', macros ? formatKcalPrecise(macros.kcal) : DASH],
    ['Carboidratos', macros ? formatGrams(macros.carbG) : DASH],
    ['Proteínas', macros ? formatGrams(macros.proteinG) : DASH],
    ['Gorduras', macros ? formatGrams(macros.fatG) : DASH],
  ] as const;

  const save = () => {
    if (grams === null || update.isPending) return;
    if (grams === entry.grams) {
      void navigate(dayHref(date));
      return;
    }
    update.mutate({ id: entry.id, grams }, { onSuccess: () => void navigate(dayHref(date)) });
  };

  return (
    <>
      <p className="text-sm text-text-muted">
        {formatKcal(entry.per100.kcal)} / 100 g (valores de quando foi registrado)
      </p>
      <PortionInput value={text} onChange={setText} />
      <section aria-labelledby={previewId} className="rounded-xl bg-surface-nested/60 p-4">
        <h2 id={previewId} className="mb-2 text-sm font-semibold text-text-muted">
          Na porção
        </h2>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
          {rows.map(([label, value]) => (
            <div key={label} className="flex flex-col">
              <dt className="text-xs text-text-muted">{label}</dt>
              <dd className="text-base font-semibold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      </section>
      {update.isError ? (
        <p role="alert" className="text-sm text-danger-text">
          {saveErrorMessage(update.error)}
        </p>
      ) : null}
      {!online ? (
        <p className="text-sm text-text-muted">Sem conexão: salve quando estiver online.</p>
      ) : null}
      <Button
        type="button"
        size="lg"
        aria-busy={update.isPending}
        disabled={grams === null || update.isPending || !online}
        onClick={save}
      >
        Salvar
      </Button>
    </>
  );
}

/** `/registro/:entryId?d=`: muda as gramas de um registro do dia (lido do cache de `['day', d]`). */
export function Component() {
  const { entryId = '' } = useParams();
  const [params] = useSearchParams();
  const requested = params.get('d');
  const date = requested && isIsoDay(requested) ? requested : todayLocal();
  const { data: day, isPending, isError, refetch } = useDay(date);
  const found = day?.meals
    .flatMap((meal) => meal.entries.map((entry) => ({ meal, entry })))
    .find(({ entry }) => entry.id === entryId);
  const back = dayHref(date);

  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col gap-4 p-4">
      {found ? (
        <>
          <h1 className="text-2xl font-bold">
            <span aria-hidden="true">{found.entry.foodEmoji} </span>
            {found.entry.foodName}
          </h1>
          <p className="text-sm text-text-muted">
            Editar registro · {found.meal.name} · {longDate(date)}
          </p>
          <EntryPortion key={found.entry.id} entry={found.entry} date={date} />
        </>
      ) : day ? (
        <>
          <h1 className="text-2xl font-bold">Registro não encontrado</h1>
          <p className="text-text-muted">Ele pode ter sido removido ou ainda estar sendo salvo.</p>
        </>
      ) : (
        <>
          <h1 className="text-2xl font-bold">Editar registro</h1>
          {isPending ? (
            <p role="status" className="text-text-muted">
              Carregando o registro…
            </p>
          ) : isError ? (
            <div role="alert" className="flex flex-col items-start gap-2">
              <p className="text-danger-text">Não foi possível carregar o dia.</p>
              <Button type="button" variant="outline" onClick={() => void refetch()}>
                Tentar de novo
              </Button>
            </div>
          ) : null}
        </>
      )}
      <Link to={back} className={buttonVariants({ variant: 'ghost', className: 'self-start' })}>
        Voltar ao dia
      </Link>
    </main>
  );
}
