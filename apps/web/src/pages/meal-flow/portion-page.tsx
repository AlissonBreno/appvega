import { foodPlausibilityWarning, scalePer100, type FoodDetail, type Macros } from '@vega/domain';
import { TriangleAlert } from 'lucide-react';
import { useId, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ApiRequestError } from '~/api/client';
import { useFood } from '~/api/foods';
import { Button, buttonVariants } from '~/components/ui/shadcn/button';
import { formatGrams, formatKcal, formatNutrient } from '~/lib/format';
import { useBatchActions } from './batch-context';
import { FlowHeading, useFlow } from './flow-context';
import { PortionInput, parsePortion } from './portion-input';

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

function PortionMacros({ per100, grams }: { per100: Macros; grams: number | null }) {
  const headingId = useId();
  const macros = grams === null ? null : scalePer100(per100, grams);
  const rows = [
    ['Calorias', macros ? formatKcal(macros.kcal) : DASH],
    ['Carboidratos', macros ? formatGrams(macros.carbG) : DASH],
    ['Proteínas', macros ? formatGrams(macros.proteinG) : DASH],
    ['Gorduras', macros ? formatGrams(macros.fatG) : DASH],
  ] as const;
  return (
    <section aria-labelledby={headingId} className="rounded-xl bg-surface-nested/60 p-4">
      <h3 id={headingId} className="mb-2 text-sm font-semibold text-text-muted">
        Na porção
      </h3>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
        {rows.map(([label, value]) => (
          <div key={label} className="flex flex-col">
            <dt className="text-xs text-text-muted">{label}</dt>
            <dd className="text-base font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function NutrientsTable({ food, grams }: { food: FoodDetail; grams: number | null }) {
  const scale = (value: number) => (grams === null ? null : (value * grams) / 100);
  const rows: Array<[label: string, value: string]> = [];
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
  if (rows.length === 0) return null;
  return (
    <table className="w-full text-sm">
      <caption className="mb-2 text-left text-sm font-semibold text-text-muted">
        Nutrientes na porção
      </caption>
      <tbody>
        {rows.map(([label, value]) => (
          <tr key={label} className="border-b border-border last:border-0">
            <th scope="row" className="py-2 text-left font-normal">
              {label}
            </th>
            <td className="py-2 text-right tabular-nums">{value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function FoodPortion({ food }: { food: FoodDetail }) {
  const { date, mealId } = useFlow();
  const navigate = useNavigate();
  const { add } = useBatchActions();
  const [text, setText] = useState('100');
  const grams = parsePortion(text);
  const per100 = per100Of(food);

  const addToBatch = () => {
    if (grams === null) return;
    add({ foodId: food.id, name: food.name, emoji: food.emoji, grams, per100, source: food.source });
    void navigate(`/refeicao/${mealId}/buscar?d=${date}`);
  };

  return (
    <>
      <p className="text-sm text-text-muted">{formatKcal(food.kcal)} / 100 g</p>
      {food.isOwn && foodPlausibilityWarning(per100) ? (
        <p className="flex items-start gap-2 rounded-lg border border-border p-3 text-sm">
          <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span>
            Atenção: as calorias não batem com os macronutrientes. Confira o cadastro deste
            alimento.
          </span>
        </p>
      ) : null}
      <PortionInput value={text} onChange={setText} />
      <PortionMacros per100={per100} grams={grams} />
      <Button type="button" size="lg" disabled={grams === null} onClick={addToBatch}>
        Adicionar
      </Button>
      <NutrientsTable food={food} grams={grams} />
      {food.source === 'taco' ? (
        <p className="text-xs text-text-muted">Fonte: TACO (NEPA/UNICAMP)</p>
      ) : null}
    </>
  );
}

/** Porção (modo adicionar): escolhe as gramas e põe o alimento no lote da refeição. */
export function Component() {
  const { foodId = '' } = useParams();
  const { date, mealId } = useFlow();
  const { data: food, isError, error, fetchStatus, refetch } = useFood(foodId);
  const notFound = error instanceof ApiRequestError && error.status === 404;

  return (
    <>
      <FlowHeading>
        {food ? (
          <>
            <span aria-hidden="true">{food.emoji} </span>
            {food.name}
          </>
        ) : notFound ? (
          'Alimento não encontrado'
        ) : (
          'Alimento'
        )}
      </FlowHeading>
      {food ? (
        <FoodPortion key={food.id} food={food} />
      ) : notFound ? null : isError ? (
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
      <div className="flex flex-wrap gap-2">
        <Link
          to={`/refeicao/${mealId}/buscar?d=${date}`}
          className={buttonVariants({ variant: 'ghost' })}
        >
          Voltar à busca
        </Link>
        {/* Só os alimentos próprios são editáveis (os da TACO, não). */}
        {food?.isOwn ? (
          <Link
            to={`/refeicao/${mealId}/editar-alimento/${food.id}?d=${date}`}
            className={buttonVariants({ variant: 'outline' })}
          >
            Editar alimento
          </Link>
        ) : null}
      </div>
    </>
  );
}
