import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import {
  DEFAULT_EMOJI,
  foodPlausibilityWarning,
  lookupQuotaCaption,
  parseDecimalBR,
  UpsertFoodBodySchema,
  type FoodDetail,
  type UpsertFoodBody,
} from '@vega/domain';
import { ChevronDown, Sparkles } from 'lucide-react';
import { use, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useForm, useWatch, type Path, type UseFormRegister } from 'react-hook-form';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { z } from 'zod';
import { ApiRequestError, NetworkError } from '~/api/client';
import {
  useCreateFood,
  useDeleteFood,
  useFood,
  useLookupNutrients,
  useNutrientLookupQuota,
  useUpdateFood,
} from '~/api/foods';
import { queryKeys } from '~/query/keys';
import { Button, buttonVariants } from '~/components/ui/shadcn/button';
import { Input } from '~/components/ui/shadcn/input';
import { Label } from '~/components/ui/shadcn/label';
import { useOnline } from '~/hooks/use-online';
import { formatGrams, formatKcal } from '~/lib/format';
import { cn } from '~/lib/utils';
import { FlowContext, useFlow, type Flow } from '~/pages/meal-flow/flow-context';
import { FlowScreen } from '~/pages/meal-flow/flow-frame';
import { EmojiField, isSingleEmoji, useEmojiSuggestionOnBlur } from './emoji-field';

/** Micronutrientes opcionais: chaves de `nutrients` (as colunas da TACO) e unidade, por 100 g. */
const NUTRIENTS = [
  ['calcium', 'Cálcio', 'mg'],
  ['iron', 'Ferro', 'mg'],
  ['sodium', 'Sódio', 'mg'],
  ['potassium', 'Potássio', 'mg'],
  ['magnesium', 'Magnésio', 'mg'],
  ['cholesterol', 'Colesterol', 'mg'],
] as const;
type NutrientKey = (typeof NUTRIENTS)[number][0];
const NUTRIENT_KEYS = new Set<string>(NUTRIENTS.map(([key]) => key));

// Limites por 100 g vindos do contrato do domain (kcal ≤ 900, gramas ≤ 100).
const shape = UpsertFoodBodySchema.shape;
const NAME_MAX = shape.name.maxLength ?? 120;
const KCAL_MAX = shape.kcal.maxValue;
const CARB_MAX = shape.carbG.maxValue;
const PROTEIN_MAX = shape.proteinG.maxValue;
const FAT_MAX = shape.fatG.maxValue;
const FIBER_MAX = shape.fiberG.unwrap().maxValue;

/** Texto decimal pt-BR: vazio (se opcional), não negativo, até `max`. */
function decimalText({ max, format, required }: { max?: number | null; format?: (n: number) => string; required?: string }) {
  return z.string().superRefine((raw, ctx) => {
    const text = raw.trim();
    if (text === '') {
      if (required) ctx.addIssue({ code: 'custom', message: required });
      return;
    }
    if (text.startsWith('-')) {
      ctx.addIssue({ code: 'custom', message: 'Não pode ser negativo' });
      return;
    }
    const value = parseDecimalBR(text);
    if (value === null) {
      ctx.addIssue({ code: 'custom', message: 'Use só números, como 12,5' });
      return;
    }
    if (max != null && format && value > max) {
      ctx.addIssue({ code: 'custom', message: `Máximo de ${format(max)}` });
    }
  });
}

const FormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Informe o nome')
    .max(NAME_MAX, `Use até ${NAME_MAX} caracteres`),
  emoji: z
    .string()
    .trim()
    .refine((text) => text === '' || isSingleEmoji(text), 'Use um único emoji'),
  kcal: decimalText({ max: KCAL_MAX, format: formatKcal, required: 'Informe as calorias' }),
  carbG: decimalText({ max: CARB_MAX, format: formatGrams, required: 'Informe os carboidratos' }),
  proteinG: decimalText({ max: PROTEIN_MAX, format: formatGrams, required: 'Informe as proteínas' }),
  fatG: decimalText({ max: FAT_MAX, format: formatGrams, required: 'Informe as gorduras' }),
  fiberG: decimalText({ max: FIBER_MAX, format: formatGrams }),
  nutrients: z.object(
    Object.fromEntries(NUTRIENTS.map(([key]) => [key, decimalText({})])) as Record<
      NutrientKey,
      ReturnType<typeof decimalText>
    >,
  ),
});
type FormValues = z.input<typeof FormSchema>;
type FormOutput = z.output<typeof FormSchema>;

/** `1.5` → `'1,5'` (o texto do campo). */
const decimalInput = (value: number | null | undefined): string =>
  value == null ? '' : String(value).replace('.', ',');

const parsed = (text: string): number | null => parseDecimalBR(text);

function defaultValues(food: FoodDetail | undefined, name: string): FormValues {
  return {
    name: food?.name ?? name,
    emoji: food?.emoji ?? '',
    kcal: decimalInput(food?.kcal),
    carbG: decimalInput(food?.carbG),
    proteinG: decimalInput(food?.proteinG),
    fatG: decimalInput(food?.fatG),
    fiberG: decimalInput(food?.fiberG),
    nutrients: Object.fromEntries(
      NUTRIENTS.map(([key]) => [key, decimalInput(food?.nutrients[key])]),
    ) as Record<NutrientKey, string>,
  };
}

/** Corpo do POST/PATCH (o PATCH substitui tudo: campo vazio é apagado). */
function toBody(values: FormOutput, emoji: string, food: FoodDetail | undefined): UpsertFoodBody {
  const number = (text: string) => parsed(text) ?? 0;
  const body: UpsertFoodBody = {
    name: values.name,
    emoji,
    kcal: number(values.kcal),
    carbG: number(values.carbG),
    proteinG: number(values.proteinG),
    fatG: number(values.fatG),
  };
  const fiber = parsed(values.fiberG);
  if (fiber !== null) body.fiberG = fiber;
  // Outras chaves que o alimento já tinha (fora destes 6 campos) continuam como estavam.
  const nutrients: Record<string, number> = Object.fromEntries(
    Object.entries(food?.nutrients ?? {}).filter(([key]) => !NUTRIENT_KEYS.has(key)),
  );
  for (const [key] of NUTRIENTS) {
    const value = parsed(values.nutrients[key]);
    if (value !== null) nutrients[key] = value;
  }
  if (Object.keys(nutrients).length > 0) body.nutrients = nutrients;
  return body;
}

function saveErrorMessage(error: unknown): string {
  if (error instanceof NetworkError) return 'Sem conexão. Tente de novo.';
  if (error instanceof ApiRequestError && error.status === 403) {
    return 'Este alimento não pode ser alterado.';
  }
  if (error instanceof ApiRequestError && error.status === 404) {
    return 'Este alimento não existe mais.';
  }
  return 'Não foi possível salvar. Tente de novo.';
}

type DecimalFieldProps = {
  name: Path<FormValues>;
  label: string;
  register: UseFormRegister<FormValues>;
  error?: string;
  className?: string;
};

/** Campo numérico com vírgula (pt-BR), erro no próprio campo. */
function DecimalField({ name, label, register, error, className }: DecimalFieldProps) {
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        className="tabular-nums"
        {...register(name)}
      />
      {error ? (
        <p id={errorId} className="text-sm text-danger-text">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** "Excluir alimento" com a confirmação na própria tela (alertdialog, foco em "Cancelar"). */
function DeleteFood({ food, onDeleted }: { food: FoodDetail; onDeleted: () => void }) {
  const remove = useDeleteFood();
  const online = useOnline();
  const [confirming, setConfirming] = useState(false);
  const titleId = useId();
  const descriptionId = useId();
  const openerRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);

  useEffect(() => {
    if (confirming) {
      wasOpen.current = true;
      cancelRef.current?.focus();
    } else if (wasOpen.current) {
      wasOpen.current = false;
      openerRef.current?.focus();
    }
  }, [confirming]);

  const cancel = () => {
    if (!remove.isPending) setConfirming(false);
  };
  const confirm = () => {
    if (remove.isPending) return;
    remove.mutate(food.id, { onSuccess: onDeleted });
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    cancel();
  };

  if (!confirming) {
    return (
      <Button
        ref={openerRef}
        type="button"
        variant="destructive"
        className="self-start"
        onClick={() => {
          remove.reset();
          setConfirming(true);
        }}
      >
        Excluir alimento
      </Button>
    );
  }

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      className="flex flex-col gap-3 rounded-xl border border-border bg-surface-nested/60 p-4"
    >
      <p id={titleId} className="text-base font-semibold text-text">
        Excluir este alimento?
      </p>
      <p id={descriptionId} className="text-sm text-text-muted">
        {food.name} some da busca e dos favoritos. Os registros já feitos continuam no diário.
      </p>
      {remove.isError ? (
        <p role="alert" className="text-sm text-danger-text">
          {remove.error instanceof NetworkError
            ? 'Sem conexão. Tente de novo.'
            : 'Não foi possível excluir. Tente de novo.'}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button ref={cancelRef} type="button" variant="outline" onClick={cancel} onKeyDown={onKeyDown}>
          Cancelar
        </Button>
        <Button
          type="button"
          variant="destructive"
          aria-busy={remove.isPending || undefined}
          disabled={remove.isPending || !online}
          onClick={confirm}
          onKeyDown={onKeyDown}
        >
          Excluir
        </Button>
      </div>
    </div>
  );
}

type FoodFormProps = {
  /** Alimento próprio em edição; ausente, cria um novo. */
  food?: FoodDetail;
  /** Nome inicial do cadastro (o termo buscado, `?nome=`). */
  initialName?: string;
  onSaved: (food: FoodDetail) => void;
  onDeleted?: () => void;
  /** Link de volta, ao lado de "Salvar". */
  back: ReactNode;
};

/** Formulário do alimento próprio, por 100 g (UC20–UC22). */
function FoodForm({ food, initialName = '', onSaved, onDeleted, back }: FoodFormProps) {
  const create = useCreateFood();
  const update = useUpdateFood();
  const mutation = food ? update : create;
  const online = useOnline();
  const queryClient = useQueryClient();
  const lookup = useLookupNutrients();
  const quota = useNutrientLookupQuota(!food);
  const atLimit = quota.data != null && quota.data.used >= quota.data.limit;
  const resetsAt = atLimit ? quota.data?.resetsAt : undefined;
  const emojiId = useId();
  // Um emoji escolhido pelo usuário (ou o do alimento em edição) nunca é trocado pela sugestão.
  const [emojiPicked, setEmojiPicked] = useState(Boolean(food));
  const [filled, setFilled] = useState(false);
  const [missedName, setMissedName] = useState<string | null>(null);
  const [initial] = useState(() => defaultValues(food, initialName));
  const [microsOpen, setMicrosOpen] = useState(() =>
    NUTRIENTS.some(([key]) => initial.nutrients[key] !== ''),
  );
  const {
    control,
    register,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<FormValues, unknown, FormOutput>({
    resolver: zodResolver(FormSchema),
    defaultValues: initial,
  });
  const [name, emoji, kcal, carbG, proteinG, fatG] = useWatch({
    control,
    name: ['name', 'emoji', 'kcal', 'carbG', 'proteinG', 'fatG'],
  });

  const applySuggestion = (value: string) =>
    setValue('emoji', value, { shouldDirty: true, shouldValidate: Boolean(errors.emoji) });
  const { suggested, onNameFocus, onNameBlur } = useEmojiSuggestionOnBlur({
    name,
    canApply: () => !emojiPicked,
    apply: applySuggestion,
    applyInitially: !food && initial.name.trim() !== '',
  });

  const per100 = {
    kcal: parsed(kcal),
    carbG: parsed(carbG),
    proteinG: parsed(proteinG),
    fatG: parsed(fatG),
  };
  const implausible =
    per100.kcal !== null &&
    per100.carbG !== null &&
    per100.proteinG !== null &&
    per100.fatG !== null &&
    foodPlausibilityWarning({
      kcal: per100.kcal,
      carbG: per100.carbG,
      proteinG: per100.proteinG,
      fatG: per100.fatG,
    });

  const fallbackEmoji = suggested ?? DEFAULT_EMOJI;

  const submit = handleSubmit(
    (values) => {
      if (mutation.isPending) return;
      const body = toBody(values, values.emoji || fallbackEmoji, food);
      if (food) update.mutate({ id: food.id, body }, { onSuccess: onSaved });
      else create.mutate(body, { onSuccess: onSaved });
    },
    (invalid) => {
      // Erro num micronutriente: abre a seção para o campo (e a mensagem) aparecer.
      if (invalid.nutrients) setMicrosOpen(true);
    },
  );

  useEffect(() => {
    if (!resetsAt) return;
    const delay = new Date(resetsAt).getTime() - Date.now();
    if (delay <= 0) return;
    const timer = window.setTimeout(() => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.nutrientLookupQuota() });
    }, delay);
    return () => window.clearTimeout(timer);
  }, [queryClient, resetsAt]);

  const nameRegistration = register('name', { onBlur: onNameBlur });
  const emojiRegistration = register('emoji', {
    onChange: (event: { target: { value: string } }) => {
      setEmojiPicked(event.target.value.trim() !== '');
    },
  });
  const nameId = `${emojiId}-name`;
  const typedName = (name ?? '').trim();
  const nameMissed = typedName !== '' && typedName === missedName;
  const lookupNotFound = lookup.isError && lookup.error instanceof ApiRequestError && lookup.error.status === 404;
  const limitMessage =
    atLimit && quota.data
      ? `Você atingiu o limite de pesquisas de hoje. ${lookupQuotaCaption(quota.data, new Date())}. Dá para preencher os campos à mão.`
      : null;
  const lookupMessage =
    lookup.isError && (!lookupNotFound || nameMissed)
      ? lookup.error instanceof ApiRequestError
        ? lookup.error.message
        : 'Não foi possível pesquisar agora. Tente de novo.'
      : null;

  return (
    <form noValidate className="flex flex-col gap-5" onSubmit={(event) => void submit(event)}>
      <div className="flex flex-col gap-2">
        <Label htmlFor={nameId}>Nome</Label>
        <Input
          id={nameId}
          type="text"
          autoComplete="off"
          aria-invalid={errors.name ? true : undefined}
          aria-describedby={errors.name ? `${nameId}-error` : undefined}
          {...nameRegistration}
          onFocus={onNameFocus}
        />
        {errors.name ? (
          <p id={`${nameId}-error`} className="text-sm text-danger-text">
            {errors.name.message}
          </p>
        ) : null}
      </div>

      <EmojiField
        id={emojiId}
        registration={emojiRegistration}
        error={errors.emoji?.message}
        errorId={`${emojiId}-error`}
        placeholder={fallbackEmoji}
        suggested={suggested}
        current={emoji}
        onUseSuggestion={(value) => {
          setEmojiPicked(true);
          applySuggestion(value);
        }}
      />

      {food ? null : (
        <div className="flex flex-col gap-2">
          <button
            type="button"
            className={cn(
              'relative flex h-12 w-full items-center justify-center gap-2 overflow-hidden rounded-xl border border-tertiary/45 bg-surface px-4 text-base font-medium text-text outline-none',
              'hover:bg-tertiary/10 focus-visible:ring-3 focus-visible:ring-ring',
              'disabled:pointer-events-none',
              lookup.isPending ? 'disabled:opacity-100' : 'disabled:opacity-50',
            )}
            disabled={typedName === '' || filled || lookup.isPending || !online || nameMissed || atLimit}
            aria-busy={lookup.isPending || undefined}
            aria-describedby={`${emojiId}-lookup`}
            onClick={() => {
              lookup.mutate(typedName, {
                onError: (error) => {
                  if (!(error instanceof ApiRequestError)) return;
                  if (error.status === 404) setMissedName(typedName);
                  if (error.status === 429) {
                    void queryClient.invalidateQueries({ queryKey: queryKeys.nutrientLookupQuota() });
                  }
                },
                onSuccess: (value) => {
                  setValue('kcal', decimalInput(value.kcal));
                  setValue('carbG', decimalInput(value.carbG));
                  setValue('proteinG', decimalInput(value.proteinG));
                  setValue('fatG', decimalInput(value.fatG));
                  setValue('fiberG', decimalInput(value.fiberG));
                  for (const [key] of NUTRIENTS) {
                    setValue(`nutrients.${key}`, decimalInput(value.nutrients[key]));
                  }
                  setEmojiPicked(true);
                  applySuggestion(value.emoji);
                  if (NUTRIENTS.some(([key]) => value.nutrients[key] != null)) setMicrosOpen(true);
                  setFilled(true);
                },
              });
            }}
          >
            {lookup.isPending ? (
              <span aria-hidden="true" className="nutrient-lookup-fill pointer-events-none absolute inset-0 bg-tertiary/30" />
            ) : null}
            <Sparkles aria-hidden="true" className="relative size-4 text-tertiary" />
            <span className="relative">
              {lookup.isPending ? 'Preenchendo com IA…' : filled ? 'Preenchido com IA' : 'Preencher com IA'}
            </span>
          </button>
          <p id={`${emojiId}-lookup`} className="text-sm text-text-muted">
            {filled
              ? 'Dá para corrigir os campos antes de salvar.'
              : 'Usa o nome para buscar uma tabela por 100 g.'}
          </p>
          {limitMessage ?? lookupMessage ? (
            <p role="alert" className="text-sm text-danger-text">
              {limitMessage ?? lookupMessage}
            </p>
          ) : null}
        </div>
      )}

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-3 text-base font-semibold text-text">Por 100 g</legend>
        <div className="grid grid-cols-2 gap-x-4 gap-y-4">
          <DecimalField
            className="col-span-2"
            name="kcal"
            label="Calorias (kcal)"
            register={register}
            error={errors.kcal?.message}
          />
          <DecimalField name="carbG" label="Carboidratos (g)" register={register} error={errors.carbG?.message} />
          <DecimalField name="proteinG" label="Proteínas (g)" register={register} error={errors.proteinG?.message} />
          <DecimalField name="fatG" label="Gorduras (g)" register={register} error={errors.fatG?.message} />
          <DecimalField name="fiberG" label="Fibras (g)" register={register} error={errors.fiberG?.message} />
        </div>
        <div role="status" aria-live="polite">
          {implausible ? (
            <p className="rounded-lg border border-border bg-surface-nested/60 px-3 py-2 text-sm text-text">
              <strong className="font-semibold">Atenção:</strong> as calorias não batem com os macros
              (4 kcal por g de carboidrato e de proteína, 9 por g de gordura). Confira os valores; dá
              para salvar mesmo assim.
            </p>
          ) : null}
        </div>
      </fieldset>

      <details
        open={microsOpen}
        onToggle={(event) => setMicrosOpen(event.currentTarget.open)}
        className="group rounded-xl border border-border bg-surface"
      >
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 text-base font-semibold text-text outline-none focus-visible:ring-3 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
          <span>Micronutrientes (opcional)</span>
          <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-text-muted group-open:rotate-180" />
        </summary>
        <div className="grid grid-cols-2 gap-x-4 gap-y-4 px-4 pt-1 pb-4">
          {NUTRIENTS.map(([key, label, unit]) => (
            <DecimalField
              key={key}
              name={`nutrients.${key}`}
              label={`${label} (${unit})`}
              register={register}
              error={errors.nutrients?.[key]?.message}
            />
          ))}
        </div>
      </details>

      {mutation.isError ? (
        <p role="alert" className="text-sm text-danger-text">
          {saveErrorMessage(mutation.error)}
        </p>
      ) : null}
      {!online ? (
        <p className="text-sm text-text-muted">Sem conexão: salve quando estiver online.</p>
      ) : null}

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <Button
          type="submit"
          size="lg"
          className="w-full sm:w-auto"
          aria-busy={mutation.isPending || undefined}
          disabled={mutation.isPending || !online}
        >
          Salvar
        </Button>
        <div className="flex justify-center sm:justify-start">{back}</div>
      </div>

      {food && onDeleted ? <DeleteFood food={food} onDeleted={onDeleted} /> : null}
    </form>
  );
}

const backLinkClass = buttonVariants({ variant: 'ghost' });

type FrameProps = { title: ReactNode; children: ReactNode };

/** Tela avulsa (`/alimentos/*`): fora do shell, com o próprio `main` e h1. */
function StandalonePage({ title, children }: FrameProps) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col gap-4 p-4">
      <h1 className="text-2xl font-bold">{title}</h1>
      {children}
    </main>
  );
}

/** Dentro do fluxo da refeição: cabeçalho e corpo rolável no quadro do fluxo. */
function FlowFrame({ title, children }: FrameProps) {
  const { mealEmoji, subtitle, close } = useFlow();
  return (
    <FlowScreen
      title={title}
      subtitle={
        <>
          {mealEmoji ? <span aria-hidden="true">{mealEmoji} </span> : null}
          {subtitle}
        </>
      }
      onClose={close}
      bodyClassName="flex flex-col gap-4"
    >
      {children}
    </FlowScreen>
  );
}

type EditFoodProps = {
  id: string;
  Frame: (props: FrameProps) => ReactNode;
  onSaved: () => void;
  onDeleted: () => void;
  /** Volta sem salvar (link ou botão), ao lado de "Salvar" e nos estados sem formulário. */
  back: ReactNode;
};

/** Edição: só alimentos próprios viram formulário; os da TACO ficam só para leitura. */
function EditFood({ id, Frame, onSaved, onDeleted, back }: EditFoodProps) {
  const { data: food, isPending, error, refetch } = useFood(id);

  if (food?.isOwn) {
    return (
      <Frame title="Editar alimento">
        <FoodForm key={food.id} food={food} onSaved={onSaved} onDeleted={onDeleted} back={back} />
      </Frame>
    );
  }
  if (food) {
    return (
      <Frame
        title={
          <>
            <span aria-hidden="true">{food.emoji} </span>
            {food.name}
          </>
        }
      >
        <p className="text-text-muted">
          Alimento da tabela TACO: não pode ser editado. Só os alimentos que você cadastrou podem.
        </p>
        <div>{back}</div>
      </Frame>
    );
  }
  if (error instanceof ApiRequestError && error.status === 404) {
    return (
      <Frame title="Alimento não encontrado">
        <p className="text-text-muted">Ele pode ter sido excluído.</p>
        <div>{back}</div>
      </Frame>
    );
  }
  return (
    <Frame title="Editar alimento">
      {isPending ? (
        <p role="status" className="text-text-muted">
          Carregando o alimento…
        </p>
      ) : (
        <div role="alert" className="flex flex-col items-start gap-2">
          <p className="text-danger-text">Não foi possível carregar o alimento.</p>
          <Button type="button" variant="outline" onClick={() => void refetch()}>
            Tentar de novo
          </Button>
        </div>
      )}
      <div>{back}</div>
    </Frame>
  );
}

const flowHref = (flow: Flow, path: string, extra: Record<string, string> = {}) =>
  `/refeicao/${flow.mealId}/${path}?${new URLSearchParams({ d: flow.date, ...extra })}`;

/** `/refeicao/:mealId/novo-alimento`: cria e volta para a busca do fluxo, já com o nome buscado. */
function FlowNewFood({ flow, initialName }: { flow: Flow; initialName: string }) {
  const navigate = useNavigate();
  const searchHref = (q: string) => flowHref(flow, 'buscar', q ? { q } : {});
  return (
    <FlowFrame title="Novo alimento">
      <FoodForm
        initialName={initialName}
        onSaved={(food) => void navigate(searchHref(food.name), { replace: true })}
        back={
          <Link to={searchHref(initialName)} className={backLinkClass}>
            Voltar à busca
          </Link>
        }
      />
    </FlowFrame>
  );
}

/**
 * `/refeicao/:mealId/editar-alimento/:foodId` (aberto pela porção): salvar volta para a porção do
 * alimento, excluir volta para a busca. Tudo dentro do fluxo, então o lote não é questionado.
 */
function FlowEditFood({ flow, foodId }: { flow: Flow; foodId: string }) {
  const navigate = useNavigate();
  const portionHref = flowHref(flow, `alimento/${foodId}`);
  return (
    <EditFood
      id={foodId}
      Frame={FlowFrame}
      onSaved={() => void navigate(portionHref, { replace: true })}
      onDeleted={() => void navigate(flowHref(flow, 'buscar'), { replace: true })}
      back={
        <Link to={portionHref} className={backLinkClass}>
          Voltar ao alimento
        </Link>
      }
    />
  );
}

/** Tela avulsa: volta para onde estava; aberta direto (sem histórico no app), vai para a Home. */
function useGoBack() {
  const navigate = useNavigate();
  const location = useLocation();
  return () => {
    if (location.key === 'default') void navigate('/', { replace: true });
    else void navigate(-1);
  };
}

function BackButton({ onClick }: { onClick: () => void }) {
  return (
    <Button type="button" variant="ghost" onClick={onClick}>
      Voltar
    </Button>
  );
}

/** `/alimentos/:id`. */
function StandaloneEditFood({ id }: { id: string }) {
  const goBack = useGoBack();
  return (
    <EditFood
      id={id}
      Frame={StandalonePage}
      onSaved={goBack}
      onDeleted={goBack}
      back={<BackButton onClick={goBack} />}
    />
  );
}

/** `/alimentos/novo`. */
function StandaloneNewFood({ initialName }: { initialName: string }) {
  const goBack = useGoBack();
  return (
    <StandalonePage title="Novo alimento">
      <FoodForm initialName={initialName} onSaved={goBack} back={<BackButton onClick={goBack} />} />
    </StandalonePage>
  );
}

/**
 * Cadastro de alimento próprio. Telas avulsas (com o próprio h1): `/alimentos/novo` e
 * `/alimentos/:id`. Dentro do fluxo (com o h2 do fluxo): `/refeicao/:mealId/novo-alimento` e
 * `/refeicao/:mealId/editar-alimento/:foodId`.
 */
export function Component() {
  const flow = use(FlowContext);
  const { id, foodId } = useParams();
  const [params] = useSearchParams();
  const initialName = params.get('nome') ?? '';

  if (flow) {
    return foodId ? (
      <FlowEditFood flow={flow} foodId={foodId} />
    ) : (
      <FlowNewFood flow={flow} initialName={initialName} />
    );
  }
  if (id) return <StandaloneEditFood id={id} />;
  return <StandaloneNewFood initialName={initialName} />;
}
