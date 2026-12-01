import type { Theme } from '@vega/domain';
import { usePatchMe } from '~/api/me';
import { useOnline } from '~/hooks/use-online';
import { useTheme } from '~/theme/use-theme';
import { writeErrorMessage } from './profile-fields';

const OPTIONS: readonly (readonly [Theme, string])[] = [
  ['system', 'Automático'],
  ['light', 'Claro'],
  ['dark', 'Escuro'],
];

/**
 * Tema (UC10): aplica na hora e grava na conta (`PATCH /me {theme}`).
 * Se a gravação falha, volta ao tema anterior e mostra o erro.
 */
export function ThemeField() {
  const { theme, setTheme } = useTheme();
  const patch = usePatchMe();
  const online = useOnline();
  const disabled = patch.isPending || !online;

  const choose = (next: Theme) => {
    if (next === theme || disabled) return;
    const previous = theme;
    setTheme(next);
    // `mutateAsync` (e não o `onError` do `mutate`): o tema volta mesmo se a tela já tiver saído.
    patch.mutateAsync({ theme: next }).catch(() => setTheme(previous));
  };

  return (
    <div className="flex flex-col gap-3">
      <fieldset disabled={disabled} className="flex flex-col gap-2">
        <legend className="sr-only">Tema do app</legend>
        <div className="grid grid-cols-3 gap-2">
          {OPTIONS.map(([value, label]) => (
            <label
              key={value}
              className="flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border border-border px-3 text-sm font-medium text-text has-checked:border-primary-text has-checked:bg-surface-nested has-focus-visible:ring-3 has-focus-visible:ring-ring has-disabled:cursor-not-allowed has-disabled:opacity-50"
            >
              <input
                type="radio"
                name="theme"
                value={value}
                checked={theme === value}
                onChange={() => choose(value)}
                className="size-4 accent-primary-text"
              />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      {patch.isError ? (
        <p role="alert" className="text-sm text-danger-text">
          {writeErrorMessage(patch.error, 'Não foi possível salvar o tema. Tente de novo.')}
        </p>
      ) : null}
      {!online ? (
        <p className="text-sm text-text-muted">Sem conexão: o tema pode ser trocado quando estiver online.</p>
      ) : null}
    </div>
  );
}
