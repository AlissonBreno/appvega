import { foodPlausibilityWarning, type FoodDetail, type Macros } from '@vega/domain';
import { Plus, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ApiRequestError } from '~/api/client';
import { useFood } from '~/api/foods';
import { Button, buttonVariants } from '~/components/ui/shadcn/button';
import { formatNutrient } from '~/lib/format';
import { useBatchActions } from './batch-context';
import { useFlow } from './flow-context';
import { FlowScreen } from './flow-frame';
import { parsePortion } from './portion-input';
import { PortionView, type NutrientFactRow } from './portion-view';

/** Micronutrientes da TACO mostrados (chaves de `nutrients`), na ordem da tabela. */
const NUTRIENTS: ReadonlyArray<readonly [key: string, label: string, unit: string]> = [
  ['cholesterol', 'Colesterol', 'mg'],
  ['calcium', 'Cálcio', 'mg'],
  ['magnesium', 'Magnésio', 'mg'],
  ['manganese', 'Manganês', 'mg'],
  ['phosphorus', 'Fósforo', 'mg'],
  ['iron', 'Ferro', 'mg'],
  ['sodium', 'Sódio', 'mg'],
  ['potassium', 'Potássio', 'mg'],
  ['copper', 'Cobre', 'mg'],
  ['zinc', 'Zinco', 'mg'],
  ['retinol', 'Retinol', 'µg'],
  ['thiamin', 'Tiamina', 'mg'],
  ['riboflavin', 'Riboflavina', 'mg'],
  ['pyridoxine', 'Piridoxina', 'mg'],
  ['niacin', 'Niacina', 'mg'],
  ['vitaminC', 'Vitamina C', 'mg'],
];

const DASH = '—';

const per100Of = (food: FoodDetail): Macros => ({
  kcal: food.kcal,
  carbG: food.carbG,
  proteinG: food.proteinG,
  fatG: food.fatG,
});

const buildExtraFacts = (food: FoodDetail, grams: number | null): NutrientFactRow[] => {
  const scale = (value: number) => (grams === null ? null : (value * grams) / 100);
  const rows: NutrientFactRow[] = [];
  if (food.fiberG !== null) {
    const fiber = scale(food.fiberG);
    rows.push(['Fibra', fiber === null ? DASH : formatNutrient(fiber, 'g')]);
  }
  for (const [key, label, unit] of NUTRIENTS) {
    const raw = food.nutrients[key];
    if (raw === undefined) continue;
    const value = scale(raw);
    rows.push([label, value === null ? DASH : formatNutrient(value, unit)]);
  }
  return rows;
};

function FoodPortion({ food }: { food: FoodDetail }) {
  const { date, mealId, mealEmoji, subtitle, goals, close } = useFlow();
  const navigate = useNavigate();
  const { add } = useBatchActions();
  const [text, setText] = useState('100');
  const grams = parsePortion(text);
  const per100 = per100Of(food);

  const addToBatch = () => {
    if (grams === null) return;
    add({ foodId: food.id, name: food.name, emoji: food.emoji, grams, per100, source: food.source });
    void navigate(`/refeicao/${mealId}/lote?d=${date}`);
  };

  return (
    <FlowScreen
      title="Adicionando em"
      subtitle={
        <>
          {mealEmoji ? <span aria-hidden="true">{mealEmoji} </span> : null}
          {subtitle}
        </>
      }
      onBack={() => void navigate(`/refeicao/${mealId}/buscar?d=${date}`)}
      onClose={close}
      footer={
        <Button
          type="button"
          size="lg"
          disabled={grams === null}
          onClick={addToBatch}
          className="w-full rounded-xl bg-text font-semibold text-background hover:bg-text/90"
        >
          <Plus aria-hidden="true" className="size-4" />
          ADICIONAR
        </Button>
      }
    >
      <PortionView
        emoji={food.emoji}
        name={food.name}
        per100={per100}
        goals={goals}
        gramsText={text}
        onGramsChange={setText}
        extraFacts={buildExtraFacts(food, grams)}
        headerAction={
          food.isOwn ? (
            <Link
              to={`/refeicao/${mealId}/editar-alimento/${food.id}?d=${date}`}
              className={buttonVariants({ variant: 'outline' })}
            >
              Editar alimento
            </Link>
          ) : null
        }
        notice={
          food.isOwn && foodPlausibilityWarning(per100) ? (
            <p className="flex items-start gap-2 rounded-xl border border-border bg-surface-nested p-3 text-sm text-text">
              <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              <span>
                Atenção: as calorias não batem com os macronutrientes. Confira o cadastro deste
                alimento.
              </span>
            </p>
          ) : null
        }
        bodyFooter={
          food.source === 'taco' ? (
            <p className="text-xs text-text-muted">Fonte: TACO (NEPA/UNICAMP)</p>
          ) : null
        }
      />
    </FlowScreen>
  );
}

/** Porção (modo adicionar): escolhe as gramas e abre o lote da refeição. */
export function Component() {
  const { foodId = '' } = useParams();
  const { date, mealId, mealEmoji, subtitle, close } = useFlow();
  const navigate = useNavigate();
  const { data: food, isError, error, fetchStatus, refetch } = useFood(foodId);
  const notFound = error instanceof ApiRequestError && error.status === 404;

  if (food) {
    return <FoodPortion key={food.id} food={food} />;
  }

  return (
    <FlowScreen
      title={notFound ? 'Alimento não encontrado' : 'Adicionando em'}
      subtitle={
        <>
          {mealEmoji ? <span aria-hidden="true">{mealEmoji} </span> : null}
          {subtitle}
        </>
      }
      onBack={() => void navigate(`/refeicao/${mealId}/buscar?d=${date}`)}
      onClose={close}
      bodyClassName="flex flex-col gap-4"
    >
      {notFound ? null : isError ? (
        <div role="alert" className="flex flex-col items-start gap-2">
          <p className="text-danger-text">Não foi possível carregar o alimento.</p>
          <Button type="button" variant="outline" onClick={() => void refetch()}>
            Tentar de novo
          </Button>
        </div>
      ) : fetchStatus === 'paused' ? (
        <p role="status" className="text-text-muted">
          Sem conexão, e este alimento ainda não foi aberto neste aparelho.
        </p>
      ) : (
        <p role="status" className="text-text-muted">
          Carregando o alimento…
        </p>
      )}
    </FlowScreen>
  );
}
