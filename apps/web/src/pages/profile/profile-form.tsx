import { zodResolver } from '@hookform/resolvers/zod';
import {
  ActivityLevelSchema,
  isoDaySchema,
  parseDecimalBR,
  PatchMeBodySchema,
  SexSchema,
  todayLocal,
  type Me,
  type PatchMeBody,
} from '@vega/domain';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { usePatchMe } from '~/api/me';
import { Button } from '~/components/ui/shadcn/button';
import { useOnline } from '~/hooks/use-online';
import { decimalInput, decimalText, Field, OfflineHint, SelectField, writeErrorMessage } from './profile-fields';

// Limites do contrato do domain.
const shape = PatchMeBodySchema.shape;
const NAME_MAX = shape.name.unwrap().maxLength ?? 80;
const heightSchema = shape.heightCm.unwrap().unwrap();
const HEIGHT_MIN = heightSchema.minValue ?? 1;
const HEIGHT_MAX = heightSchema.maxValue ?? 300;

const SEX_OPTIONS = [
  ['', 'Não informar'],
  ['female', 'Feminino'],
  ['male', 'Masculino'],
] as const;

const ACTIVITY_OPTIONS = [
  ['', 'Não informar'],
  ['sedentary', 'Sedentário'],
  ['light', 'Leve'],
  ['moderate', 'Moderado'],
  ['active', 'Ativo'],
  ['very_active', 'Muito ativo'],
] as const;

const FormSchema = z.object({
  name: z.string().trim().min(1, 'Informe o nome').max(NAME_MAX, `Use até ${NAME_MAX} caracteres`),
  sex: z.union([z.literal(''), SexSchema]),
  birthDate: z
    .string()
    .refine((day) => day === '' || isoDaySchema.safeParse(day).success, 'Data inválida')
    .refine((day) => day === '' || day <= todayLocal(), 'A data não pode ser no futuro'),
  heightCm: decimalText({
    integer: true,
    check: (value) =>
      value < HEIGHT_MIN || value > HEIGHT_MAX
        ? `Informe entre ${HEIGHT_MIN} e ${HEIGHT_MAX} cm`
        : null,
  }),
  activityLevel: z.union([z.literal(''), ActivityLevelSchema]),
});
type FormValues = z.input<typeof FormSchema>;
type FormOutput = z.output<typeof FormSchema>;

const defaults = (me: Me): FormValues => ({
  name: me.name,
  sex: me.sex ?? '',
  birthDate: me.birthDate ?? '',
  heightCm: decimalInput(me.heightCm),
  activityLevel: me.activityLevel ?? '',
});

/** Campo vazio vira `null` (apaga o dado na conta). */
const toBody = (values: FormOutput): PatchMeBody => ({
  name: values.name,
  sex: values.sex || null,
  birthDate: values.birthDate || null,
  heightCm: parseDecimalBR(values.heightCm),
  activityLevel: values.activityLevel || null,
});

/**
 * Dados do perfil (UC06). Só o nome é obrigatório; os demais são opcionais na v1 e ficam
 * guardados para o cálculo de metas da v2.
 */
export function ProfileForm({ me }: { me: Me }) {
  const patch = usePatchMe();
  const online = useOnline();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormValues, unknown, FormOutput>({
    resolver: zodResolver(FormSchema),
    defaultValues: defaults(me),
  });

  const submit = handleSubmit((values) => {
    if (patch.isPending) return;
    patch.mutate(toBody(values));
  });

  return (
    <form noValidate className="flex w-full min-w-0 flex-col gap-4" onSubmit={(event) => void submit(event)}>
      <Field
        label="Nome"
        type="text"
        autoComplete="name"
        error={errors.name?.message}
        {...register('name')}
      />
      <p className="text-sm text-text-muted">
        Os campos abaixo são opcionais. Eles vão servir para calcular as metas numa próxima versão.
      </p>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <SelectField label="Sexo" options={SEX_OPTIONS} {...register('sex')} />
        <Field
          label="Data de nascimento"
          type="date"
          max={todayLocal()}
          autoComplete="bday"
          error={errors.birthDate?.message}
          {...register('birthDate')}
        />
        <Field
          label="Altura (cm)"
          type="text"
          inputMode="numeric"
          autoComplete="off"
          className="tabular-nums"
          error={errors.heightCm?.message}
          {...register('heightCm')}
        />
        <SelectField label="Nível de atividade" options={ACTIVITY_OPTIONS} {...register('activityLevel')} />
      </div>
      <div role="status" aria-live="polite" className="text-sm">
        {patch.isSuccess ? <p className="text-primary-text">Perfil salvo.</p> : null}
      </div>
      {patch.isError ? (
        <p role="alert" className="text-sm text-danger-text">
          {writeErrorMessage(patch.error)}
        </p>
      ) : null}
      <OfflineHint online={online} />
      <Button
        type="submit"
        className="self-start"
        aria-busy={patch.isPending || undefined}
        disabled={patch.isPending || !online}
      >
        Salvar perfil
      </Button>
    </form>
  );
}
