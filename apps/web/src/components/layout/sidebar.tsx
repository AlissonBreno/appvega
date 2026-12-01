import { useContext } from 'react';
import { Link, useLocation } from 'react-router';
import { AuthContext } from '~/auth/use-auth';
import { cn } from '~/lib/utils';
import { isNavActive, NAV_ITEMS } from './nav-items';

/** Menu lateral do desktop, no padrão do protótipo. */
export function Sidebar() {
  const name = useContext(AuthContext)?.me?.name;
  const { pathname } = useLocation();

  return (
    <aside className="bg-surface flex min-h-0 w-[232px] shrink-0 flex-col gap-8 overflow-y-auto border-r border-border px-4 pb-6">
      <div className="-mx-4 flex flex-col items-start gap-2 border-b border-border px-4 py-4">
        <p className="text-text-muted min-h-8 text-sm leading-8">Olá,</p>
        {name ? <p className="text-text text-xl leading-[21px] font-bold">{name}</p> : null}
      </div>
      <nav aria-label="Menu lateral" className="flex flex-1 flex-col gap-4">
        {NAV_ITEMS.map((item) => {
          const { to, label, icon: Icon } = item;
          const active = isNavActive(pathname, item);
          return (
            <Link
              key={to}
              to={to}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'focus-visible:ring-ring text-text-muted relative flex min-h-14 items-center gap-3 rounded-2xl py-2 pr-4 pl-3 text-base font-medium outline-none focus-visible:ring-2',
                active && 'bg-border text-text',
              )}
            >
              {active ? (
                <span
                  data-active-indicator
                  aria-hidden="true"
                  className="bg-primary absolute top-3.5 bottom-3.5 -left-[13px] w-[3px] rounded-full"
                />
              ) : null}
              <span
                className={cn(
                  'grid size-9 shrink-0 place-items-center rounded-full',
                  active && 'bg-text text-surface',
                )}
              >
                <Icon aria-hidden="true" className="size-[18px]" />
              </span>
              {label}
            </Link>
          );
        })}
      </nav>
      <div className="flex flex-col gap-1">
        <p className="text-text-muted text-xs leading-[1.4]">Monitoramento nutricional</p>
        <p className="text-text-muted font-mono text-xs leading-[14px]">v{__APP_VERSION__}</p>
      </div>
    </aside>
  );
}
