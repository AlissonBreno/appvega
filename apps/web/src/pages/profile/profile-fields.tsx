import { parseDecimalBR } from '@vega/domain';
import { useId, type ComponentProps, type ReactNode } from 'react';
import { z } from 'zod';
import { ApiRequestError, NetworkError } from '~/api/client';
import { Input } from '~/components/ui/shadcn/input';
import { Label } from '~/components/ui/shadcn/label';
import { cn } from '~/lib/utils';

/** Seção do Perfil: um cartão com título h2 (a página já tem o h1 "Perfil & metas"). */
export function ProfileSection({
  title,
  children,
  className,
  bare = false,
}: {
  title: string;
  children: ReactNode;
  className?: string;
  /** Sem o cartão próprio: a seção mora dentro de outro card (Ferramentas). */
  bare?: boolean;
}) {
  const headingId = useId();
  return (
    <section
      aria-labelledby={headingId}
      className={cn(
        bare
          ? 'flex flex-col gap-3 border-t border-border pt-4'
          : 'flex flex-col gap-4 rounded-xl bg-surface p-4 ring-1 ring-foreground/10',
        className,
      )}
    >
      <h2 id={headingId} className={cn('font-semibold text-text', bare ? 'text-base' : 'text-lg')}>
        {title}
      </h2>
      {children}
    </section>
  );
}

const describedBy = (...ids: (string | false | undefined)[]) =>
  ids.filter(Boolean).join(' ') || undefined;

type FieldProps = Omit<ComponentProps<'input'>, 'id'> & {
  label: string;
  error?: string;
  /** Texto de apoio abaixo do campo (também ligado por `aria-describedby`). */
  hint?: ReactNode;
};

/** Campo com rótulo, erro no próprio campo (`aria-invalid` + `aria-describedby`) e dica opcional. */
export function Field({ label, error, hint, className, ...input }: FieldProps) {
  const id = useId();
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(error && errorId, hint ? hintId : undefined)}
        className={className}
        {...input}
      />
      {error ? (
        <p id={errorId} className="text-sm text-danger-text">
          {error}
        </p>
      ) : null}
      {hint ? (
        <p id={hintId} className="text-sm text-text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

type SelectFieldProps = Omit<ComponentProps<'select'>, 'id'> & {
  label: string;
  options: readonly (readonly [value: string, label: string])[];
};

/** `<select>` nativo com rótulo e a mesma altura (44 px) dos campos de texto. */
export function SelectField({ label, options, ...select }: SelectFieldProps) {
  const id = useId();
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <select
        id={id}
        className="h-11 w-full rounded-lg border border-input bg-transparent px-3 text-base text-text outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring disabled:opacity-50 md:text-sm dark:bg-input/30"
        {...select}
      >
        {options.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
    </div>
  );
}

type DecimalTextOptions = {
  /** Mensagem quando vazio; sem ela, o campo é opcional. */
  required?: string;
  /** Só aceita inteiros (ex.: kcal da meta, altura). */
  integer?: boolean;
  /** Valida o número já convertido; devolve a mensagem de erro ou `null`. */
  check?: (value: number) => string | null;
};

/** Texto numérico pt-BR (aceita vírgula, via `parseDecimalBR`), validado como texto do campo. */
export function decimalText({ required, integer, check }: DecimalTextOptions = {}) {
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
    if (integer && !Number.isInteger(value)) {
      ctx.addIssue({ code: 'custom', message: 'Use um número inteiro' });
      return;
    }
    const message = check?.(value);
    if (message) ctx.addIssue({ code: 'custom', message });
  });
}

/** `72.4` → `'72,4'` (o texto do campo); `null` → `''`. */
export const decimalInput = (value: number | null | undefined): string =>
  value == null ? '' : String(value).replace('.', ',');

/** Mensagem de falha de uma escrita: sem rede, limite de tentativas ou genérica. */
export function writeErrorMessage(error: unknown, fallback = 'Não foi possível salvar. Tente de novo.') {
  if (error instanceof NetworkError) return 'Sem conexão. Tente de novo.';
  if (error instanceof ApiRequestError && error.status === 429) {
    return 'Muitas tentativas. Aguarde um pouco e tente de novo.';
  }
  return fallback;
}

/** Aviso de escrita indisponível sem rede (as escritas ficam desabilitadas). */
export function OfflineHint({ online }: { online: boolean }) {
  return online ? null : (
    <p className="text-sm text-text-muted">Sem conexão: salve quando estiver online.</p>
  );
}
