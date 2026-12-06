import { todayLocal, type Entry, type Macros } from '@vega/domain';
import { Plus } from 'lucide-react';
import { useId, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { ApiRequestError, NetworkError } from '~/api/client';
import { useDay, useUpdateEntry } from '~/api/diary';
import { useFood } from '~/api/foods';
import { Button, buttonVariants } from '~/components/ui/shadcn/button';
import { useDesktop } from '~/hooks/use-desktop';
import { useOnline } from '~/hooks/use-online';
import { dayHref, isIsoDay, longDate } from '~/pages/home/dates';
import { FlowContext } from '~/pages/meal-flow/flow-context';
import { FlowContainer, FlowScreen } from '~/pages/meal-flow/flow-frame';
import { parsePortion, portionText } from '~/pages/meal-flow/portion-input';
import { buildNutritionFacts, PortionView } from '~/pages/meal-flow/portion-view';

/** Lido pelo `AppShell`: no celular, a edição cobre a tela e a barra de abas some. */
export const handle = { coversShell: true };

const saveErrorMessage = (error: unknown): string => {
  if (error instanceof NetworkError) return 'Sem conexão. Tente de novo.';
  if (error instanceof ApiRequestError && error.status === 404) {
    return 'Este registro não existe mais.';
  }
  return 'Não foi possível salvar. Tente de novo.';
};

type EntryPortionProps = {
  entry: Entry;
  date: string;
  mealEmoji: string;
  subtitle: string;
  goals: Macros;
  onClose: () => void;
};

/** Edição da porção com o `per100` congelado no registro (nunca o alimento como está hoje). */
const EntryPortion = ({
  entry,
  date,
  mealEmoji,
  subtitle,
  goals,
  onClose,
}: EntryPortionProps) => {
  const online = useOnline();
  const update = useUpdateEntry(date);
  // Carrega os nutrientes da Tabela Nutricional (calorias e macros continuam usando `entry.per100` congelado).
  const { data: food } = useFood(entry.foodId);
  const [text, setText] = useState(() => portionText(entry.grams));
  const grams = parsePortion(text);

  const save = () => {
    if (grams === null || update.isPending) return;
    if (grams === entry.grams) {
      onClose();
      return;
    }
    update.mutate({ id: entry.id, grams }, { onSuccess: onClose });
  };

  return (
    <FlowScreen
      title="Adicionando em"
      subtitle={
        <>
          <span aria-hidden="true">{mealEmoji} </span>
          {subtitle}
        </>
      }
      onBack={onClose}
      onClose={onClose}
      footer={
        <div className="flex flex-col gap-2">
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
            className="w-full rounded-xl bg-text font-semibold text-background hover:bg-text/90"
          >
            <Plus aria-hidden="true" className="size-4" />
            SALVAR NA REFEIÇÃO
          </Button>
        </div>
      }
    >
      <PortionView
        emoji={entry.foodEmoji}
        name={entry.foodName}
        per100={entry.per100}
        goals={goals}
        gramsText={text}
        onGramsChange={setText}
        preciseKcal
        facts={buildNutritionFacts(food, grams)}
        bodyFooter={
          food?.source === 'taco' ? (
            <p className="text-xs text-text-muted">Fonte: TACO (NEPA/UNICAMP)</p>
          ) : null
        }
        disabled={update.isPending}
      />
    </FlowScreen>
  );
};

/**
 * `/registro/:entryId?d=`: filha da Home, abre em diálogo no desktop e página `100dvh` no celular.
 * Altera apenas as gramas (PATCH) usando o `per100` congelado do registro, fora do lote.
 */
export function Component() {
  const { entryId = '' } = useParams();
  const [params] = useSearchParams();
  const requested = params.get('d');
  const date = requested && isIsoDay(requested) ? requested : todayLocal();
  const desktop = useDesktop();
  const navigate = useNavigate();
  const headingId = useId();
  const { data: day, isPending, isError, refetch } = useDay(date);
  const found = day?.meals
    .flatMap((meal) => meal.entries.map((entry) => ({ meal, entry })))
    .find(({ entry }) => entry.id === entryId);

  const back = dayHref(date);
  const close = () => void navigate(back);
  const subtitle = found ? `${found.meal.name} · ${longDate(date)}` : longDate(date);
  const flow = {
    date,
    mealId: found?.meal.id ?? '',
    mealName: found?.meal.name ?? null,
    mealEmoji: found?.meal.emoji ?? null,
    subtitle,
    goals: day?.goals ?? null,
    close,
    dialog: desktop,
    headingId,
  };

  return (
    <FlowContainer desktop={desktop} headingId={headingId} onClose={close}>
      <FlowContext value={flow}>
        {found && day ? (
          <EntryPortion
            key={found.entry.id}
            entry={found.entry}
            date={date}
            mealEmoji={found.meal.emoji}
            subtitle={subtitle}
            goals={day.goals}
            onClose={close}
          />
        ) : day ? (
          <FlowScreen
            title="Registro não encontrado"
            subtitle={longDate(date)}
            onBack={close}
            onClose={close}
            bodyClassName="flex flex-col gap-4"
          >
            <p className="text-text-muted">
              Ele pode ter sido removido ou ainda estar sendo salvo.
            </p>
            <Link to={back} className={buttonVariants({ variant: 'ghost', className: 'self-start' })}>
              Voltar ao dia
            </Link>
          </FlowScreen>
        ) : (
          <FlowScreen
            title="Editar registro"
            subtitle={longDate(date)}
            onBack={close}
            onClose={close}
            bodyClassName="flex flex-col gap-4"
          >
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
            <Link to={back} className={buttonVariants({ variant: 'ghost', className: 'self-start' })}>
              Voltar ao dia
            </Link>
          </FlowScreen>
        )}
      </FlowContext>
    </FlowContainer>
  );
}
