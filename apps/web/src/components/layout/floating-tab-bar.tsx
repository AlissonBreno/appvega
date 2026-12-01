import { NavLink, useLocation } from 'react-router';
import { isNavActive, NAV_ITEMS } from './nav-items';

const ITEM = 72;

/** Índice da aba ativa. Rotas fora das abas (o fluxo da refeição) ficam em Início. */
const activeIndexFor = (pathname: string) => {
  const index = NAV_ITEMS.findIndex((item) => isNavActive(pathname, item));
  return index < 0 ? 0 : index;
};

/** Pílula flutuante do celular: só ícones, com o disco ativo deslizando. */
export function FloatingTabBar() {
  const { pathname } = useLocation();
  const activeItem = NAV_ITEMS[activeIndexFor(pathname)] ?? NAV_ITEMS[0];
  if (!activeItem) return null;
  const ActiveIcon = activeItem.icon;

  return (
    <nav
      aria-label="Barra de abas"
      className="pointer-events-none fixed inset-x-0 z-40 flex justify-center bottom-[max(1rem,env(safe-area-inset-bottom))]"
    >
      <div className="pointer-events-auto relative flex h-[72px] items-center">
        <div aria-hidden="true" className="bg-surface border-border absolute inset-x-0 top-1 h-16 rounded-full border" />
        {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            aria-label={label}
            className="focus-visible:ring-ring text-text-muted relative z-[1] grid size-[72px] place-items-center rounded-full outline-none focus-visible:ring-2"
          >
            <Icon aria-hidden="true" className="size-[22px]" />
          </NavLink>
        ))}
        <div
          data-active-indicator
          aria-hidden="true"
          className="bg-text text-surface pointer-events-none absolute top-0 left-0 z-[2] grid size-[72px] place-items-center rounded-full transition-transform duration-200"
          style={{ transform: `translateX(${NAV_ITEMS.indexOf(activeItem) * ITEM}px)` }}
        >
          <ActiveIcon className="size-[22px]" />
        </div>
      </div>
    </nav>
  );
}
