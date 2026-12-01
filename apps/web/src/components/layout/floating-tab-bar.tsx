import { NavLink } from 'react-router';
import { cn } from '~/lib/utils';
import { NAV_ITEMS } from './nav-items';

/** Barra de abas flutuante do mobile. */
export function FloatingTabBar() {
  return (
    <nav
      aria-label="Barra de abas"
      className="border-border bg-surface fixed inset-x-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-md justify-around rounded-full border p-1 shadow-lg"
    >
      {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          className={({ isActive }) =>
            cn(
              'focus-visible:ring-ring flex min-h-11 min-w-11 flex-1 flex-col items-center justify-center rounded-full px-4 text-xs relative font-medium outline-none focus-visible:ring-2',
              isActive ? 'bg-surface-nested text-primary-text font-semibold' : 'text-text-muted',
            )
          }
        >
          {({ isActive }) => (
            <>
              {isActive ? <span data-active-indicator aria-hidden="true" className="bg-primary-text absolute bottom-1 h-0.5 w-6 rounded-full" /> : null}
              <Icon aria-hidden="true" className="size-5" />
              {label}
            </>
          )}
        </NavLink>
      ))}
    </nav>
  );
}
