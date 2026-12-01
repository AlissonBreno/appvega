import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { LoginBodySchema } from '@vega/domain';
import { useForm } from 'react-hook-form';
import { Navigate, useLocation } from 'react-router';
import { ApiRequestError, NetworkError } from '~/api/client';
import { useAuth } from '~/auth/use-auth';
import { Button } from '~/components/ui/shadcn/button';
import { Input } from '~/components/ui/shadcn/input';
import { Label } from '~/components/ui/shadcn/label';

function loginErrorMessage(error: Error): string {
  if (error instanceof ApiRequestError && error.status === 401) return 'E-mail ou senha incorretos';
  if (error instanceof ApiRequestError && error.status === 429) {
    return 'Muitas tentativas. Tente de novo em alguns minutos.';
  }
  if (error instanceof NetworkError) return 'Sem conexão. Tente de novo quando estiver online.';
  return 'Não foi possível entrar. Tente de novo.';
}

/** Destino guardado pelo `RequireAuth`; só caminhos internos do app. */
function redirectTarget(state: unknown): string {
  const from = (state as { from?: unknown } | null)?.from;
  return typeof from === 'string' && from.startsWith('/') && !from.startsWith('//') ? from : '/';
}

/**
 * Login (rota sob demanda: o zod e o react-hook-form ficam fora do pacote inicial).
 * Depois de entrar, o `AuthProvider` aplica o tema da conta e esta tela leva ao destino.
 */
export function Component() {
  const { status, login } = useAuth();
  const location = useLocation();
  const mutation = useMutation({ mutationFn: login });
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(LoginBodySchema),
    defaultValues: { email: '', password: '' },
  });

  if (status === 'authenticated') return <Navigate to={redirectTarget(location.state)} replace />;
  // Abertura em andamento (quem já tem sessão nem vê o formulário) ou logout ainda limpando.
  if (status === 'loading' || status === 'signing-out') return null;

  // Ao editar um campo depois de uma falha, a mensagem do servidor some.
  const clearServerError = () => {
    if (mutation.isError) mutation.reset();
  };

  return (
    <main className="flex min-h-dvh items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-sm">
        <p className="text-sm font-bold tracking-[0.3em] text-primary-text">VEGA</p>
        <h1 className="mt-2 text-2xl font-bold text-text">Entrar</h1>
        <p className="mt-1 text-sm text-text-muted">Suas calorias e macros do dia, num lugar só.</p>

        <form
          noValidate
          className="mt-8 flex flex-col gap-5"
          onSubmit={handleSubmit((values) => mutation.mutate(values))}
        >
          <div className="flex flex-col gap-2">
            <Label htmlFor="login-email">E-mail</Label>
            <Input
              id="login-email"
              type="email"
              autoComplete="username"
              inputMode="email"
              autoCapitalize="none"
              spellCheck={false}
              aria-invalid={errors.email ? true : undefined}
              aria-describedby={errors.email ? 'login-email-error' : undefined}
              {...register('email', { onChange: clearServerError })}
            />
            {errors.email ? (
              <p id="login-email-error" className="text-sm text-danger-text">
                Informe um e-mail válido.
              </p>
            ) : null}
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="login-password">Senha</Label>
            <Input
              id="login-password"
              type="password"
              autoComplete="current-password"
              aria-invalid={errors.password ? true : undefined}
              aria-describedby={errors.password ? 'login-password-error' : undefined}
              {...register('password', { onChange: clearServerError })}
            />
            {errors.password ? (
              <p id="login-password-error" className="text-sm text-danger-text">
                Informe a senha.
              </p>
            ) : null}
          </div>

          {mutation.error ? (
            <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-danger-text">
              {loginErrorMessage(mutation.error)}
            </p>
          ) : null}

          <Button
            type="submit"
            size="lg"
            className="w-full"
            disabled={mutation.isPending}
            aria-busy={mutation.isPending || undefined}
          >
            Entrar
          </Button>
        </form>
      </div>
    </main>
  );
}
