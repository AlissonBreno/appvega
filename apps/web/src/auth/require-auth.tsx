import { Navigate, Outlet, useLocation } from 'react-router';
import { useAuth } from './use-auth';

/** Estado de navegação que o login usa para voltar à tela pedida. */
export type LoginRedirectState = { from: string };

/** Rota de layout das telas autenticadas: sem sessão, leva ao login guardando o destino. */
export function RequireAuth() {
  const { status } = useAuth();
  const location = useLocation();

  // Abertura ou logout em andamento: nada aparece até a sessão ser decidida.
  if (status === 'loading' || status === 'signing-out') return null;
  if (status === 'anonymous') {
    const state: LoginRedirectState = { from: `${location.pathname}${location.search}` };
    return <Navigate to="/login" replace state={state} />;
  }
  return <Outlet />;
}
