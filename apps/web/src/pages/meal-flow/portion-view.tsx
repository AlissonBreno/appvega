import { scalePer100, type FoodDetail, type Macros } from '@vega/domain';
import { ChevronDown } from 'lucide-react';
import type { ReactNode } from 'react';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '~/components/ui/shadcn/collapsible';
import {
  formatGrams,
  formatKcalNumber,
  formatKcalPreciseNumber,
} from '~/lib/format';
import { PortionInput, parsePortion } from './portion-input';

const DASH = '—';

const MACRO_COLUMNS = [
  { key: 'carbG', emoji: '🍞', label: 'Carboidratos', fill: 'bg-carb' },
  { key: 'proteinG', emoji: '🍗', label: 'Proteínas', fill: 'bg-protein' },
  { key: 'fatG', emoji: '🥑', label: 'Gorduras', fill: 'bg-fat' },
] as const;

const factFormat = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });

type FactSpec = {
  label: string;
  unit: string;
  scales: boolean;
  read: (food: FoodDetail) => number | null | undefined;
};

/** Mesmo conjunto e ordem de informações da Tabela Nutricional do protótipo (`deprecated`). */
const NUTRITION_FACTS: readonly FactSpec[] = [
  { label: 'Umidade', unit: '%', scales: false, read: (food) => food.nutrients.moisture },
  { label: 'Colesterol', unit: 'mg', scales: true, read: (food) => food.nutrients.cholesterol },
  { label: 'Fibra alimentar', unit: 'g', scales: true, read: (food) => food.fiberG },
  { label: 'Cinzas', unit: 'g', scales: true, read: (food) => food.nutrients.ash },
  { label: 'Cálcio', unit: 'mg', scales: true, read: (food) => food.nutrients.calcium },
  { label: 'Magnésio', unit: 'mg', scales: true, read: (food) => food.nutrients.magnesium },
];

export type NutrientFactRow = readonly [label: string, value: string];

/** Monta as 6 linhas da Tabela Nutricional escaladas pela porção (ou `NA <unidade>` quando ausente). */
export const buildNutritionFacts = (
  food: FoodDetail | undefined,
  grams: number | null,
): NutrientFactRow[] =>
  NUTRITION_FACTS.map((spec) => {
    const raw = food ? spec.read(food) : undefined;
    if (raw === null || raw === undefined) {
      return [spec.label, `NA ${spec.unit}`] as const;
    }
    if (!spec.scales) {
      return [spec.label, `${factFormat.format(raw)} ${spec.unit}`] as const;
    }
    if (grams === null) {
      return [spec.label, DASH] as const;
    }
    const scaled = (raw * grams) / 100;
    return [spec.label, `${factFormat.format(scaled)} ${spec.unit}`] as const;
  });

const macroPercent = (grams: number, goal: number): number =>
  goal > 0 ? Math.min(100, Math.max(0, (grams / goal) * 100)) : 0;

type PortionViewProps = {
  emoji: string;
  name: string;
  per100: Macros;
  goals: Macros | null;
  gramsText: string;
  onGramsChange: (text: string) => void;
  /** Na edição, mantém até 1 casa decimal nas kcal (ex.: `315,2`). */
  preciseKcal?: boolean;
  /** Linhas da Tabela Nutricional recolhida (padrão do `deprecated`). */
  facts: NutrientFactRow[];
  /** Aviso de plausibilidade (alimento próprio) ou nota adicional. */
  notice?: ReactNode;
  /** Ação opcional ao lado do nome (ex.: "Editar alimento"). */
  headerAction?: ReactNode;
  /** Conteúdo ao final do corpo (ex.: crédito TACO ou erro/offline). */
  bodyFooter?: ReactNode;
  disabled?: boolean;
};

/**
 * Corpo compartilhado entre adição (`portion-page`) e edição (`edit-entry-page`), no padrão do
 * `AddFood`: identidade, caixa de kcal, 3 colunas de macros contra a meta do dia, Tabela
 * Nutricional recolhida e controle de gramas (±10 g + atalhos).
 */
export const PortionView = ({
  emoji,
  name,
  per100,
  goals,
  gramsText,
  onGramsChange,
  preciseKcal = false,
  facts,
  notice,
  headerAction,
  bodyFooter,
  disabled = false,
}: PortionViewProps) => {
  const grams = parsePortion(gramsText);
  const macros = grams === null ? null : scalePer100(per100, grams);
  const kcalNumber =
    macros === null
      ? DASH
      : preciseKcal
        ? formatKcalPreciseNumber(macros.kcal)
        : formatKcalNumber(macros.kcal);

  return (
    <div className="flex flex-col gap-6">
      <div className="-mx-4 -mt-4 flex flex-col gap-6 border-b border-border bg-surface p-4">
        <div className="flex items-center gap-4">
          <span aria-hidden="true" className="shrink-0 text-[32px] leading-[1.15]">
            {emoji}
          </span>
          <h3 className="min-w-0 flex-1 text-2xl leading-[1.2] font-bold text-text">{name}</h3>
          {headerAction}
        </div>

        {notice}

        <section aria-label="Na porção" className="flex flex-col gap-6">
          <div className="flex items-baseline justify-center gap-2 rounded-2xl border border-border bg-surface-nested p-6">
            <p className="text-[32px] leading-[1.15] font-bold text-text tabular-nums">
              {kcalNumber}
            </p>
            <p className="text-xs leading-[1.4] font-medium text-text-muted">kcal</p>
          </div>

          <div className="flex gap-4">
            {MACRO_COLUMNS.map(({ key, emoji: macroEmoji, label, fill }) => {
              const value = macros ? macros[key] : null;
              const goal = goals ? goals[key] : 0;
              return (
                <div key={key} className="flex min-w-0 flex-1 flex-col gap-2">
                  <div className="flex items-center gap-2">
                    <span aria-hidden="true">{macroEmoji}</span>
                    <span className="text-base leading-[21px] font-bold text-text tabular-nums">
                      {value === null ? DASH : formatGrams(value)}
                    </span>
                  </div>
                  <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-border">
                    <div
                      className={`h-full rounded-full ${fill} motion-safe:transition-[width] motion-safe:duration-300`}
                      style={{ width: `${macroPercent(value ?? 0, goal)}%` }}
                    />
                  </div>
                  <span className="text-xs leading-[17px] text-text-muted">{label}</span>
                </div>
              );
            })}
          </div>
        </section>

        <Collapsible className="overflow-hidden rounded-2xl border border-border bg-surface">
          <CollapsibleTrigger className="group flex min-h-11 w-full cursor-pointer items-center justify-between gap-4 bg-surface-nested px-4 py-3 text-left text-base leading-[1.3] font-medium text-text outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset">
            <span>Tabela Nutricional</span>
            <ChevronDown
              aria-hidden="true"
              className="size-4 shrink-0 text-text-muted transition-transform group-data-[panel-open]:rotate-180"
            />
          </CollapsibleTrigger>
          <CollapsibleContent>
            <table className="w-full text-sm">
              <caption className="sr-only">Tabela Nutricional</caption>
              <tbody>
                {facts.map(([label, value]) => (
                  <tr key={label} className="border-t border-border">
                    <th scope="row" className="py-3 pl-4 text-left font-normal text-text">
                      {label}
                    </th>
                    <td className="py-3 pr-4 text-right font-medium text-text tabular-nums">
                      {value}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CollapsibleContent>
        </Collapsible>
      </div>

      <PortionInput value={gramsText} onChange={onGramsChange} disabled={disabled} />

      {bodyFooter}
    </div>
  );
};
