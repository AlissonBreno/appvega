import { Outlet } from 'react-router';
import { AuthProvider } from '~/auth/auth-provider';
import { OfflineBanner } from '~/components/shared/offline-banner';

/** Raiz do roteador: a sessão e a faixa de offline valem para todas as telas. */
export function RootLayout() {
  return (
    <AuthProvider>
      <OfflineBanner />
      <Outlet />
    </AuthProvider>
  );
}
