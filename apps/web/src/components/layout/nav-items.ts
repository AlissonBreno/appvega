import { House, UserRound, type LucideIcon } from 'lucide-react';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end: boolean;
}

export const NAV_ITEMS: readonly NavItem[] = [
  { to: '/', label: 'Início', icon: House, end: true },
  { to: '/perfil', label: 'Perfil', icon: UserRound, end: false },
];

/** Aba ativa. O fluxo da refeição fica sob o Início, como no protótipo. */
export const isNavActive = (pathname: string, item: NavItem): boolean => {
  if (item.to === '/' && pathname.startsWith('/refeicao')) return true;
  if (item.end) return pathname === item.to;
  return pathname === item.to || pathname.startsWith(`${item.to}/`);
};
