import type { Theme } from '@vega/domain';
import { Lightbulb } from 'lucide-react';
import { useId } from 'react';
import { usePatchMe } from '~/api/me';
import { useOnline } from '~/hooks/use-online';
import { cn } from '~/lib/utils';
import { useTheme } from '~/theme/use-theme';
import { writeErrorMessage } from './profile-fields';

/**
 * Modo escuro (UC10), no interruptor do protótipo. Aplica na hora e grava na conta
 * (`PATCH /me {theme}`). Se a gravação falha, volta ao tema anterior.
 * "Usar tema do sistema" devolve a opção Automático, que o interruptor sozinho não representa.
 */
export function ThemeField() {
  const { theme, setTheme } = useTheme();
  const patch = usePatchMe();
  const online = useOnline();
  const headingId = useId();
  const disabled = patch.isPending || !online;
  const isDark = theme === 'dark';
  const caption =
    theme === 'dark' ? 'Tema escuro ativo' : theme === 'light' ? 'Tema claro ativo' : 'Tema do sistema';

  const choose = (next: Theme) => {
    if (next === theme || disabled) return;
    const previous = theme;
    setTheme(next);
    patch.mutateAsync({ theme: next }).catch(() => setTheme(previous));
  };

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <h2 id={headingId} className="sr-only">
        Tema
      </h2>
      <div className="flex items-center gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-border">
          <Lightbulb
            aria-hidden="true"
            className={cn('size-[18px]', isDark ? 'text-fat' : 'text-text-muted')}
          />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-base leading-[21px] font-medium text-text">Modo Escuro</span>
          <span className="text-xs leading-[17px] font-medium text-text-muted">{caption}</span>
        </span>
        <input
          type="checkbox"
          role="switch"
          aria-label="Modo Escuro"
          className="relative h-[26px] w-11 shrink-0 cursor-pointer appearance-none rounded-full bg-border transition-colors after:absolute after:top-[3px] after:left-[3px] after:size-5 after:rounded-full after:bg-surface after:transition-transform after:content-[''] checked:bg-primary checked:after:translate-x-[18px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
          checked={isDark}
          disabled={disabled}
          onChange={(event) => choose(event.target.checked ? 'dark' : 'light')}
        />
      </div>
      {theme !== 'system' ? (
        <button
          type="button"
          className="self-start text-sm text-text-muted underline-offset-2 hover:underline disabled:opacity-50"
          disabled={disabled}
          onClick={() => choose('system')}
        >
          Usar tema do sistema
        </button>
      ) : null}
      {patch.isError ? (
        <p role="alert" className="text-sm text-danger-text">
          {writeErrorMessage(patch.error, 'Não foi possível salvar o tema. Tente de novo.')}
        </p>
      ) : null}
      {!online ? (
        <p className="text-sm text-text-muted">Sem conexão: o tema pode ser trocado quando estiver online.</p>
      ) : null}
    </section>
  );
}
