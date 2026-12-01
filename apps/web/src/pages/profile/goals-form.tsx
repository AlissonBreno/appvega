import { zodResolver } from '@hookform/resolvers/zod';
import {
  goalsMacroWarning,
  macroKcal,
  parseDecimalBR,
  PostGoalsBodySchema,
  proteinPerKg,
  todayLocal,
  type Goals,
} from '@vega/domain';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { ApiRequestError } from '~/api/client';
import type { useSaveGoals } from '~/api/me';
import { Button } from '~/components/ui/shadcn/button';
import { useOnline } from '~/hooks/use-online';
import { formatDay, formatGrams, formatKcal, formatPerKg } from '~/lib/format';
import { decimalInput, decimalText, Field, OfflineHint, writeErrorMessage } from './profile-fields';

// Limites do contrato do domain (kcal inteira até 20000, gramas até 5000).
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

function saveErrorMessage(error: unknown): string {
  // 422: `effectiveFrom` fora da janela do servidor (relógio do aparelho muito errado).
  if (error instanceof ApiRequestError && error.status === 422) return error.message;
  return writeErrorMessage(error);
}

type GoalsFormProps = {
  /**
   * Mutação do POST, criada por quem monta o formulário: o formulário é recriado quando as metas
   * recarregam depois de salvar, e a confirmação "Metas salvas." precisa sobreviver a isso.
   */
  save: ReturnType<typeof useSaveGoals>;
  /** Metas em vigor hoje (valores iniciais do formulário). */
  goals: Goals;
  /** Peso mais recente, para a proteína em g/kg; `null` sem peso registrado. */
  latestWeightKg: number | null;
};

/**
 * Metas manuais (UC08). A kcal digitada é a meta: a soma dos macros (4/4/9) é só informativa,
 * com aviso quando difere mais de 5%. Salvar cria uma versão que vale a partir de hoje.
 */
export function GoalsForm({ save, goals, latestWeightKg }: GoalsFormProps) {
  const online = useOnline();
  const {
    control,
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(FormSchema),
    defaultValues: {
      kcal: decimalInput(goals.kcal),
      carbG: decimalInput(goals.carbG),
      proteinG: decimalInput(goals.proteinG),
      fatG: decimalInput(goals.fatG),
    },
  });
  const [kcalText, carbText, proteinText, fatText] = useWatch({
    control,
    name: ['kcal', 'carbG', 'proteinG', 'fatG'],
  });

  const kcal = parseDecimalBR(kcalText);
  const carbG = parseDecimalBR(carbText);
  const proteinG = parseDecimalBR(proteinText);
  const fatG = parseDecimalBR(fatText);
  const hasMacros = carbG !== null && proteinG !== null && fatG !== null;
  const fromMacros = hasMacros ? macroKcal(carbG, proteinG, fatG) : null;
  const warning =
    hasMacros && kcal !== null ? goalsMacroWarning({ kcal, carbG, proteinG, fatG }) : null;
  const perKg = proteinG !== null ? proteinPerKg(proteinG, latestWeightKg) : null;

  const submit = handleSubmit((values) => {
    if (save.isPending) return;
    save.mutate({
      effectiveFrom: todayLocal(),
      kcal: number(values.kcal),
      carbG: number(values.carbG),
      proteinG: number(values.proteinG),
      fatG: number(values.fatG),
    });
  });

  const decimal = { type: 'text', inputMode: 'decimal', autoComplete: 'off', className: 'tabular-nums' } as const;

  return (
    <form noValidate className="flex flex-col gap-4" onSubmit={(event) => void submit(event)}>
      <p className="text-sm text-text-muted">Em vigor desde {formatDay(goals.effectiveFrom)}.</p>
      <div className="grid grid-cols-2 gap-4">
        <Field
          label="Calorias (kcal)"
          {...decimal}
          inputMode="numeric"
          error={errors.kcal?.message}
          {...register('kcal')}
        />
        <Field label="Carboidratos (g)" {...decimal} error={errors.carbG?.message} {...register('carbG')} />
        <Field label="Proteínas (g)" {...decimal} error={errors.proteinG?.message} {...register('proteinG')} />
        <Field label="Gorduras (g)" {...decimal} error={errors.fatG?.message} {...register('fatG')} />
      </div>

      <div role="status" aria-live="polite" className="flex flex-col gap-2 text-sm">
        {fromMacros !== null ? (
          <p className="text-text-muted">
            <span className="tabular-nums">{formatKcal(fromMacros)} pelos macros</span>
            {perKg !== null ? (
              <>
                {' · '}
                <span className="tabular-nums">{formatPerKg(perKg)} de proteína</span>
              </>
            ) : null}
          </p>
        ) : null}
        {warning ? (
          <p className="rounded-lg border border-border bg-surface-nested/60 px-3 py-2 text-text">
            <strong className="font-semibold">Atenção:</strong> as calorias dos macros diferem mais de
            5% da meta de calorias. A meta salva é a que você digitou.
          </p>
        ) : null}
        {save.isSuccess ? <p className="text-primary-text">Metas salvas.</p> : null}
      </div>

      {save.isError ? (
        <p role="alert" className="text-sm text-danger-text">
          {saveErrorMessage(save.error)}
        </p>
      ) : null}
      <OfflineHint online={online} />

      <Button
        type="submit"
        className="self-start"
        aria-busy={save.isPending || undefined}
        disabled={save.isPending || !online}
      >
        Salvar metas
      </Button>
    </form>
  );
}
