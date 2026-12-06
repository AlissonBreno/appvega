import { zodResolver } from '@hookform/resolvers/zod';
import {
  goalsMacroWarning,
  parseDecimalBR,
  PostGoalsBodySchema,
  todayLocal,
  type Goals,
} from '@vega/domain';
import { Save } from 'lucide-react';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { ApiRequestError } from '~/api/client';
import type { useSaveGoals } from '~/api/me';
import { Button } from '~/components/ui/shadcn/button';
import { useOnline } from '~/hooks/use-online';
import { formatDay, formatGrams, formatKcal } from '~/lib/format';
import { cn } from '~/lib/utils';
import { GOAL_STEPS, type GoalField } from './goal-draft';
import { GoalRow } from './goal-row';
import { decimalInput, decimalText, OfflineHint, writeErrorMessage } from './profile-fields';

const shape = PostGoalsBodySchema.shape;
const KCAL_MAX = shape.kcal.maxValue ?? 20000;
const GRAMS_MAX = shape.carbG.maxValue ?? 5000;

const max = (limit: number, format: (n: number) => string) => (value: number) =>
  value > limit ? `Máximo de ${format(limit)}` : null;

const FormSchema = z.object({
  kcal: decimalText({ required: 'Informe as calorias', integer: true, check: max(KCAL_MAX, formatKcal) }),
  carbG: decimalText({ required: 'Informe os carboidratos', check: max(GRAMS_MAX, formatGrams) }),
  proteinG: decimalText({ required: 'Informe as proteínas', check: max(GRAMS_MAX, formatGrams) }),
  fatG: decimalText({ required: 'Informe as gorduras', check: max(GRAMS_MAX, formatGrams) }),
});
type FormValues = z.input<typeof FormSchema>;

const number = (text: string) => parseDecimalBR(text) ?? 0;

const saveErrorMessage = (error: unknown): string => {
  if (error instanceof ApiRequestError && error.status === 422) return error.message;
  return writeErrorMessage(error);
};

const ROWS: readonly {
  field: GoalField;
  emoji: string;
  label: string;
  unit: 'kcal' | 'g';
  accent: 'secondary' | 'carb' | 'protein' | 'fat';
}[] = [
  { field: 'kcal', emoji: '🔥', label: 'Calorias', unit: 'kcal', accent: 'secondary' },
  { field: 'carbG', emoji: '🍞', label: 'Carboidratos', unit: 'g', accent: 'carb' },
  { field: 'proteinG', emoji: '🥚', label: 'Proteínas', unit: 'g', accent: 'protein' },
  { field: 'fatG', emoji: '🥑', label: 'Gordura', unit: 'g', accent: 'fat' },
];

type GoalsFormProps = {
  /**
   * Mutação do POST, criada por quem monta o formulário: o formulário é recriado quando as metas
   * recarregam depois de salvar, e a confirmação "Metas salvas." precisa sobreviver a isso.
   */
  save: ReturnType<typeof useSaveGoals>;
  /** Metas em vigor hoje (valores iniciais do formulário). */
  goals: Goals;
  /** Peso mais recente, para a legenda em g/kg; `null` sem peso registrado. */
  latestWeightKg: number | null;
};

/**
 * Metas manuais (UC08), no formato do protótipo: cada macro entre − e +, com g/kg e kcal.
 * A kcal digitada é a meta. A soma dos macros (4/4/9) só avisa quando difere mais de 5%.
 * Salvar cria uma versão que vale a partir de hoje.
 */
export function GoalsForm({ save, goals, latestWeightKg }: GoalsFormProps) {
  const online = useOnline();
  const saved: FormValues = {
    kcal: decimalInput(goals.kcal),
    carbG: decimalInput(goals.carbG),
    proteinG: decimalInput(goals.proteinG),
    fatG: decimalInput(goals.fatG),
  };
  const {
    control,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(FormSchema),
    mode: 'onChange',
    defaultValues: saved,
  });
  const [kcalText, carbText, proteinText, fatText] = useWatch({
    control,
    name: ['kcal', 'carbG', 'proteinG', 'fatG'],
  });
  const draft: FormValues = {
    kcal: kcalText ?? '',
    carbG: carbText ?? '',
    proteinG: proteinText ?? '',
    fatG: fatText ?? '',
  };
  const parsed = FormSchema.safeParse(draft);
  const changed =
    parsed.success && (Object.keys(draft) as GoalField[]).some((field) => draft[field] !== saved[field]);
  const warning = parsed.success
    ? goalsMacroWarning({
        kcal: number(draft.kcal),
        carbG: number(draft.carbG),
        proteinG: number(draft.proteinG),
        fatG: number(draft.fatG),
      })
    : null;
  const label = save.isPending ? 'Salvando...' : changed ? 'Salvar alterações' : 'Sem alterações';
  const active = changed || save.isPending;

  const submit = handleSubmit((values) => {
    if (!changed || save.isPending || !online) return;
    save.mutate({
      effectiveFrom: todayLocal(),
      kcal: number(values.kcal),
      carbG: number(values.carbG),
      proteinG: number(values.proteinG),
      fatG: number(values.fatG),
    });
  });

  const edit = (field: GoalField, value: string) => {
    setValue(field, value, { shouldValidate: true, shouldDirty: true });
  };

  return (
    <form noValidate className="flex flex-col" onSubmit={(event) => void submit(event)}>
      <p className="text-sm text-text-muted">Em vigor desde {formatDay(goals.effectiveFrom)}.</p>
      {ROWS.map((row) => (
        <GoalRow
          key={row.field}
          emoji={row.emoji}
          label={row.label}
          field={row.field}
          value={draft[row.field]}
          unit={row.unit}
          accent={row.accent}
          step={GOAL_STEPS[row.field]}
          weightKg={latestWeightKg}
          disabled={save.isPending}
          error={errors[row.field]?.message}
          onChange={(value) => edit(row.field, value)}
        />
      ))}

      <div role="status" aria-live="polite" className="flex flex-col gap-2 text-sm">
        {warning ? (
          <p className="rounded-lg border border-border bg-surface-nested/60 px-3 py-2 text-text">
            <strong className="font-semibold">Atenção:</strong> as calorias dos macros diferem mais de
            5% da meta de calorias. A meta salva é a que você digitou.
          </p>
        ) : null}
        {save.isSuccess ? <p className="text-primary-text">Metas salvas.</p> : null}
      </div>

      {save.isError ? (
        <p role="alert" className="mt-2 text-sm text-danger-text">
          {saveErrorMessage(save.error)}
        </p>
      ) : null}
      <div className="mt-2">
        <OfflineHint online={online} />
      </div>

      <Button
        type="submit"
        aria-busy={save.isPending || undefined}
        disabled={!changed || save.isPending || !online}
        className={cn(
          'mt-4 h-[60px] w-full gap-2 rounded-xl text-base font-normal',
          active
            ? 'border-transparent bg-text text-background hover:bg-text/90 disabled:opacity-100'
            : 'border-border bg-transparent text-text-muted disabled:opacity-55',
        )}
      >
        <Save aria-hidden="true" className="size-4" />
        {label}
      </Button>
    </form>
  );
}
