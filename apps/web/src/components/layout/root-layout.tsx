import { Outlet } from 'react-router';

/** Raiz do roteador. Os providers de autenticação e de dados entram nas tasks 17 e 18. */
export function RootLayout() {
  return <Outlet />;
}
