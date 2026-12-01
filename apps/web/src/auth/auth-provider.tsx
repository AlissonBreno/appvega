import { useIsRestoring, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import type { LoginBody, LoginResponse, Me } from '@vega/domain';
import { useEffect, useEffectEvent, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import {
  apiFetch,
  ApiRequestError,
  onSessionExpired,
  refreshOnce,
  setAccessToken,
} from '~/api/client';
import { meQuery } from '~/api/me';
import { clearLocalData, rememberUser } from '~/query/clear-local-data';
import { useTheme } from '~/theme/use-theme';
import { AuthContext, type AuthStatus } from './use-auth';

type Bootstrap = { status: 'authenticated'; me?: Me } | { status: 'anonymous' };

/**
 * Decide a sessão na abertura: renova o token pelo cookie e busca o `/me`.
 * Sem resposta do servidor (rede ou erro dele), um usuário no cache restaurado abre o app em modo
 * só leitura; um 401 (sem sessão) ou um cache vazio leva ao login.
 */
async function bootstrap(client: QueryClient): Promise<Bootstrap> {
  try {
    await refreshOnce();
    // 'always': com o navegador "offline" o TanStack pausaria a busca e a abertura não terminaria.
    const me = await client.fetchQuery({
      ...meQuery,
      staleTime: 0,
      retry: false,
      networkMode: 'always',
    });
    return { status: 'authenticated', me };
  } catch (error) {
    if (error instanceof ApiRequestError && error.status === 401) {
      setAccessToken(null);
      return { status: 'anonymous' };
    }
    const cached = client.getQueryData(meQuery.queryKey);
    return cached ? { status: 'authenticated' } : { status: 'anonymous' };
  }
}

/**
 * Sessão do app (spec §8): o token fica só na memória (`apiFetch`), o refresh vai pelo cookie.
 * Fica dentro da rota raiz, para poder navegar no logout.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const client = useQueryClient();
  const isRestoring = useIsRestoring();
  const navigate = useNavigate();
  const { setTheme } = useTheme();
  const [status, setStatus] = useState<AuthStatus>('loading');
  const { data: me } = useQuery({ ...meQuery, enabled: status === 'authenticated' });

  const finishBootstrap = useEffectEvent((result: Bootstrap) => {
    // Só a abertura sai de 'loading': um login feito antes de a abertura terminar prevalece.
    if (status !== 'loading') return;
    if (result.status === 'authenticated' && result.me) setTheme(result.me.theme);
    setStatus(result.status);
  });

  useEffect(() => {
    // O cache do IndexedDB precisa estar restaurado para saber se há um usuário salvo.
    if (isRestoring) return;
    let active = true;
    void bootstrap(client).then((result) => {
      if (active) finishBootstrap(result);
    });
    return () => {
      active = false;
    };
  }, [isRestoring, client]);

  useEffect(() => onSessionExpired(() => setStatus('anonymous')), []);

  const login = async (body: LoginBody) => {
    const { accessToken, user } = await apiFetch<LoginResponse>('/auth/login', {
      method: 'POST',
      json: body,
    });
    setAccessToken(accessToken);
    // Outro usuário (ou nenhum registro) neste aparelho: apaga o cache local antes de seguir.
    await rememberUser(user.id, client);
    client.setQueryData(meQuery.queryKey, user);
    setTheme(user.theme);
    setStatus('authenticated');
  };

  const logout = async () => {
    try {
      await apiFetch<void>('/auth/logout', { method: 'POST' });
    } catch {
      // Sem rede (ou sessão já encerrada no servidor): sai deste aparelho mesmo assim.
    }
    setAccessToken(null);
    // As telas protegidas saem antes de o cache ser apagado, para não buscarem de novo.
    setStatus('anonymous');
    await clearLocalData(client);
    await navigate('/login', { replace: true });
  };

  return (
    <AuthContext value={{ status, me: status === 'authenticated' ? me : undefined, login, logout }}>
      {children}
    </AuthContext>
  );
}
