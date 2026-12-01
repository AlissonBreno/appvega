import { Button } from '~/components/ui/shadcn/button';
import { useTheme } from '~/theme/use-theme';

/** Tela provisória até o roteador (task 16). */
export function App() {
  const { theme, setTheme } = useTheme();
  const next = theme === 'dark' ? 'light' : 'dark';

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 p-4">
      <h1 className="text-3xl font-bold">Vega</h1>
      <p className="text-text-muted">v{__APP_VERSION__}</p>
      <Button onClick={() => setTheme(next)}>
        {next === 'dark' ? 'Usar tema escuro' : 'Usar tema claro'}
      </Button>
    </main>
  );
}
