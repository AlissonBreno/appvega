import { zodResolver } from '@hookform/resolvers/zod';
import { isoDaySchema, parseDecimalBR, PutWeightBodySchema, todayLocal } from '@vega/domain';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { usePutWeight } from '~/api/me';
import { Button } from '~/components/ui/shadcn/button';
import { useOnline } from '~/hooks/use-online';
import { formatKg } from '~/lib/format';
import { decimalText, Field, OfflineHint, writeErrorMessage } from './profile-fields';

// Limites do contrato do domain: acima de 20 kg e até 400 kg.
const weightSchema = PutWeightBodySchema.shape.weightKg;
const WEIGHT_MIN = weightSchema.minValue ?? 20;
const WEIGHT_MAX = weightSchema.maxValue ?? 400;
const RANGE_MESSAGE = `Informe um peso acima de ${formatKg(WEIGHT_MIN)} e até ${formatKg(WEIGHT_MAX)}`;

const FormSchema = z.object({
  date: z
    .string()
    .min(1, 'Informe a data')
    .pipe(isoDaySchema)
    // Comparação de texto AAAA-MM-DD, no dia local.
    .refine((day) => day <= todayLocal(), 'A data não pode ser no futuro'),
  weightKg: decimalText({
    required: 'Informe o peso',
    check: (value) => (weightSchema.safeParse(value).success ? null : RANGE_MESSAGE),
  }),
});
type FormValues = z.input<typeof FormSchema>;

/** Registro de peso (UC07): um por dia; salvar de novo no mesmo dia substitui. */
export function WeightForm() {
  const put = usePutWeight();
  const online = useOnline();
  const today = todayLocal();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(FormSchema),
    defaultValues: { date: today, weightKg: '' },
  });

  const submit = handleSubmit(({ date, weightKg }) => {
    if (put.isPending) return;
    put.mutate({ date, weightKg: parseDecimalBR(weightKg) ?? 0 });
  });

  return (
    <form noValidate className="flex w-full min-w-0 flex-col gap-4" onSubmit={(event) => void submit(event)}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Data" type="date" max={today} error={errors.date?.message} {...register('date')} />
        <Field
          label="Peso (kg)"
          type="text"
          inputMode="decimal"
          autoComplete="off"
          className="tabular-nums"
          error={errors.weightKg?.message}
          {...register('weightKg')}
        />
      </div>
      <div role="status" aria-live="polite" className="text-sm">
        {put.isSuccess ? <p className="text-primary-text">Peso salvo.</p> : null}
      </div>
      {put.isError ? (
        <p role="alert" className="text-sm text-danger-text">
          {writeErrorMessage(put.error)}
        </p>
      ) : null}
      <OfflineHint online={online} />
      <Button
        type="submit"
        className="self-start"
        aria-busy={put.isPending || undefined}
        disabled={put.isPending || !online}
      >
        Salvar peso
      </Button>
    </form>
  );
}
