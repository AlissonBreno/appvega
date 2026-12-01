import { NavLink } from 'react-router';
import { cn } from '~/lib/utils';
import { NAV_ITEMS } from './nav-items';

/** Menu lateral do desktop. */
export function Sidebar() {
  return (
    <nav
      aria-label="Menu lateral"
      className="border-border bg-surface sticky top-0 flex h-dvh w-60 shrink-0 flex-col gap-1 border-r p-4"
    >
      <span className="text-text mb-4 px-3 text-xl font-bold">Vega</span>
      {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          className={({ isActive }) =>
            cn(
              'focus-visible:ring-ring flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm relative font-medium outline-none focus-visible:ring-2',
              isActive ? 'bg-surface-nested text-primary-text font-semibold' : 'text-text-muted',
            )
          }
        >
          {({ isActive }) => (
            <>
              {isActive ? <span data-active-indicator aria-hidden="true" className="bg-primary-text absolute inset-y-2 left-0 w-1 rounded-full" /> : null}
              <Icon aria-hidden="true" className="size-5" />
              {label}
            </>
          )}
        </NavLink>
      ))}
    </nav>
  );
}
