import { zodResolver } from '@hookform/resolvers/zod';
import { ChangePasswordBodySchema } from '@vega/domain';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { ApiRequestError } from '~/api/client';
import { useChangePassword } from '~/api/me';
import { Button } from '~/components/ui/shadcn/button';
import { useOnline } from '~/hooks/use-online';
import { Field, OfflineHint, writeErrorMessage } from './profile-fields';

// Limites do contrato do domain: senha nova com 8 a 256 caracteres.
const shape = ChangePasswordBodySchema.shape;
const NEW_MIN = shape.newPassword.minLength ?? 8;
const MAX = shape.newPassword.maxLength ?? 256;

const FormSchema = z
  .object({
    currentPassword: z.string().min(1, 'Informe a senha atual').max(MAX, `Use até ${MAX} caracteres`),
    newPassword: z
      .string()
      .min(NEW_MIN, `Use pelo menos ${NEW_MIN} caracteres`)
      .max(MAX, `Use até ${MAX} caracteres`),
    confirmPassword: z.string().min(1, 'Confirme a nova senha'),
  })
  .refine((values) => values.confirmPassword === values.newPassword, {
    path: ['confirmPassword'],
    message: 'As senhas não coincidem',
  });
type FormValues = z.input<typeof FormSchema>;

const EMPTY: FormValues = { currentPassword: '', newPassword: '', confirmPassword: '' };
const FIELDS = ['currentPassword', 'newPassword'] as const;

/**
 * Trocar senha (UC05). A API mantém esta sessão e encerra as outras; senha atual errada
 * responde 400 com `fields.currentPassword`, mostrado no próprio campo.
 * As senhas nunca são registradas nem repetidas na tela, e os campos são limpos após o sucesso.
 */
export function ChangePasswordForm() {
  const change = useChangePassword();
  const online = useOnline();
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<FormValues>({ resolver: zodResolver(FormSchema), defaultValues: EMPTY });

  const submit = handleSubmit(({ currentPassword, newPassword }) => {
    if (change.isPending) return;
    change.mutate(
      { currentPassword, newPassword },
      {
        // Sem argumentos: o `reset` volta aos valores padrão (vazios) e limpa o próprio <form>.
        // Com valores, ele contaria com um novo `ref` dos campos, que o React Compiler não refaz.
        onSuccess: () => reset(),
        onError: (error) => {
          if (!(error instanceof ApiRequestError) || !error.fields) return;
          for (const name of FIELDS) {
            const message = error.fields[name];
            if (message) setError(name, { message }, { shouldFocus: true });
          }
        },
      },
    );
  });

  // Erro de campo devolvido pela API fica no campo; os demais aparecem no alerta.
  const apiFields = change.error instanceof ApiRequestError ? change.error.fields : undefined;
  const fieldError = FIELDS.some((name) => apiFields?.[name]);

  return (
    <form noValidate className="flex flex-col gap-4" onSubmit={(event) => void submit(event)}>
      <Field
        label="Senha atual"
        type="password"
        autoComplete="current-password"
        error={errors.currentPassword?.message}
        {...register('currentPassword')}
      />
      <Field
        label="Nova senha"
        type="password"
        autoComplete="new-password"
        error={errors.newPassword?.message}
        {...register('newPassword')}
      />
      <Field
        label="Confirmar nova senha"
        type="password"
        autoComplete="new-password"
        error={errors.confirmPassword?.message}
        {...register('confirmPassword')}
      />
      <div role="status" aria-live="polite" className="text-sm">
        {change.isSuccess ? (
          <p className="text-primary-text">Senha alterada. As outras sessões foram encerradas.</p>
        ) : null}
      </div>
      {change.isError && !fieldError ? (
        <p role="alert" className="text-sm text-danger-text">
          {writeErrorMessage(change.error, 'Não foi possível trocar a senha. Tente de novo.')}
        </p>
      ) : null}
      <OfflineHint online={online} />
      <Button
        type="submit"
        className="self-start"
        aria-busy={change.isPending || undefined}
        disabled={change.isPending || !online}
      >
        Trocar senha
      </Button>
    </form>
  );
}
