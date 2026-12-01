import { Outlet } from 'react-router';
import { OfflineBanner } from '~/components/shared/offline-banner';

/** Raiz do roteador: a faixa de offline vale para todas as telas. O provider de sessão entra na Task 18. */
export function RootLayout() {
  return (
    <>
      <OfflineBanner />
      <Outlet />
    </>
  );
}
