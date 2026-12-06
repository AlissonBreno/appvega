import { zodResolver } from '@hookform/resolvers/zod';
import { CreateMealBodySchema, DEFAULT_EMOJI, MAX_ACTIVE_MEALS, type Meal } from '@vega/domain';
import type { RefObject } from 'react';
import { useForm, type UseFormSetError } from 'react-hook-form';
import { z } from 'zod';
import { ApiRequestError, NetworkError } from '~/api/client';
import { useCreateMeal, useUpdateMeal } from '~/api/meals';
import { Button } from '~/components/ui/shadcn/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '~/components/ui/shadcn/dialog';
import { useOnline } from '~/hooks/use-online';
import { isSingleEmoji } from '~/pages/foods/emoji-field';
import { Field, OfflineHint } from '../profile-fields';

/** Limite do nome vindo do contrato do domain (40). */
const NAME_MAX = CreateMealBodySchema.shape.name.maxLength ?? 40;

const FormSchema = z.object({
  name: z.string().trim().min(1, 'Informe o nome').max(NAME_MAX, `Use até ${NAME_MAX} caracteres`),
  emoji: z
    .string()
    .trim()
    .refine((text) => text === '' || isSingleEmoji(text), 'Use um único emoji'),
});
type FormValues = z.input<typeof FormSchema>;
type FormOutput = z.output<typeof FormSchema>;

export const DUPLICATE_NAME = 'Já existe uma refeição com esse nome';

/** O que o diálogo edita: uma refeição nova ou uma existente. */
export type MealDialogTarget = { kind: 'create' } | { kind: 'edit'; meal: Meal };

/** Mensagem geral (fora dos campos) de uma falha ao salvar. */
function saveErrorMessage(error: unknown): string {
  if (error instanceof NetworkError) return 'Sem conexão. Tente de novo.';
  if (error instanceof ApiRequestError) {
    if (error.status === 422 && !error.fields) {
      return `Você já tem ${MAX_ACTIVE_MEALS} refeições ativas. Arquive uma antes de criar outra.`;
    }
    if (error.status === 404) return 'Esta refeição não existe mais.';
    if (error.status === 429) return 'Muitas tentativas. Aguarde um pouco e tente de novo.';
  }
  return 'Não foi possível salvar. Tente de novo.';
}

/** Leva os erros da API aos campos: 409 é nome repetido; 400/422 com `fields` vão campo a campo. */
function applyFieldErrors(error: unknown, setError: UseFormSetError<FormValues>): boolean {
  if (!(error instanceof ApiRequestError)) return false;
  if (error.status === 409) {
    setError('name', { message: DUPLICATE_NAME }, { shouldFocus: true });
    return true;
  }
  let mapped = false;
  for (const field of ['name', 'emoji'] as const) {
    const message = error.fields?.[field];
    if (message) {
      setError(field, { message }, { shouldFocus: !mapped });
      mapped = true;
    }
  }
  return mapped;
}

/** Formulário do diálogo (montado de novo a cada abertura, pela `key`). */
function MealForm({ meal, onSaved }: { meal?: Meal; onSaved: () => void }) {
  const create = useCreateMeal();
  const update = useUpdateMeal();
  const mutation = meal ? update : create;
  const online = useOnline();
  const fallbackEmoji = meal?.emoji ?? DEFAULT_EMOJI;
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<FormValues, unknown, FormOutput>({
    resolver: zodResolver(FormSchema),
    defaultValues: { name: meal?.name ?? '', emoji: meal?.emoji ?? '' },
  });

  const submit = handleSubmit(({ name, emoji }) => {
    if (mutation.isPending) return;
    const body = { name, emoji: emoji || fallbackEmoji };
    const callbacks = {
      onSuccess: onSaved,
      onError: (error: unknown) => {
        applyFieldErrors(error, setError);
      },
    };
    if (meal) update.mutate({ id: meal.id, ...body }, callbacks);
    else create.mutate(body, callbacks);
  });

  // Erros que foram para os campos não se repetem no aviso geral.
  const generalError =
    mutation.isError &&
    !(mutation.error instanceof ApiRequestError && (mutation.error.status === 409 || mutation.error.fields))
      ? saveErrorMessage(mutation.error)
      : null;

  return (
    <form noValidate className="flex flex-col gap-4" onSubmit={(event) => void submit(event)}>
      <Field
        label="Nome"
        type="text"
        autoComplete="off"
        error={errors.name?.message}
        {...register('name')}
      />
      <Field
        label="Emoji"
        type="text"
        autoComplete="off"
        spellCheck={false}
        placeholder={fallbackEmoji}
        className="w-20 text-center text-2xl"
        error={errors.emoji?.message}
        hint={`Um emoji. Em branco, usamos ${fallbackEmoji}.`}
        {...register('emoji')}
      />
      {generalError ? (
        <p role="alert" className="text-sm text-danger-text">
          {generalError}
        </p>
      ) : null}
      <OfflineHint online={online} />
      <DialogFooter>
        <Button
          type="submit"
          aria-busy={mutation.isPending || undefined}
          disabled={mutation.isPending || !online}
        >
          Salvar
        </Button>
      </DialogFooter>
    </form>
  );
}

type DialogProps = {
  target: MealDialogTarget | null;
  onClose: () => void;
  /** Para onde o foco volta ao fechar (o botão que abriu o diálogo). */
  finalFocus: RefObject<HTMLElement | null>;
};

/** Diálogo de nome e emoji de uma refeição (UC12 e UC13). */
export function MealFormDialog({ target, onClose, finalFocus }: DialogProps) {
  const meal = target?.kind === 'edit' ? target.meal : undefined;
  return (
    <Dialog
      open={target !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent finalFocus={finalFocus}>
        <DialogHeader>
          <DialogTitle>{meal ? 'Editar refeição' : 'Nova refeição'}</DialogTitle>
          <DialogDescription>
            {meal
              ? 'O nome e o emoji valem para todos os dias.'
              : 'Ela aparece em todos os dias, inclusive nos anteriores.'}
          </DialogDescription>
        </DialogHeader>
        {target ? <MealForm key={meal?.id ?? 'new'} meal={meal} onSaved={onClose} /> : null}
      </DialogContent>
    </Dialog>
  );
}
