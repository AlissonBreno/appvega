import { useIsRestoring, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import type { LoginBody, LoginResponse, Me } from '@vega/domain';
import { useEffect, useEffectEvent, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { flushSync } from 'react-dom';
import {
  apiFetch,
  ApiRequestError,
  getSessionGeneration,
  onSessionExpired,
  refreshOnce,
  SessionChangedError,
  setAccessToken,
  withTimeout,
} from '~/api/client';
import { meQuery } from '~/api/me';
import { clearLocalData, rememberUser } from '~/query/clear-local-data';
import { useTheme } from '~/theme/use-theme';
import { AuthContext, type AuthStatus } from './use-auth';

/**
 * Pede ao navegador para não apagar o cache offline (IndexedDB) sob pressão de espaço, como o
 * Safari faz com PWAs pouco usadas (spec R3). Sem suporte ou com recusa, segue igual.
 */
function requestPersistentStorage(): void {
  try {
    void navigator.storage?.persist?.().catch(() => {});
  } catch {
    // API ausente ou bloqueada: o cache continua, só sem a garantia
  }
}

/** Tempo máximo do refresh e do `/me` na abertura: depois disso, conta como sem rede. */
export const STARTUP_TIMEOUT_MS = 10_000;

type Bootstrap = { status: 'authenticated'; me?: Me } | { status: 'anonymous' };

/**
 * Decide a sessão na abertura: renova o token pelo cookie e busca o `/me`.
 * Sem resposta do servidor (rede ou erro dele), um usuário no cache restaurado abre o app em modo
 * só leitura; um 401 (sem sessão) ou um cache vazio leva ao login.
 */
async function bootstrap(client: QueryClient, timeoutMs: number): Promise<Bootstrap> {
  const startedAt = getSessionGeneration();
  try {
    await refreshOnce(withTimeout(timeoutMs));
    // 'always': com o navegador "offline" o TanStack pausaria a busca e a abertura não terminaria.
    const me = await client.fetchQuery({
      ...meQuery,
      queryFn: ({ signal }) => apiFetch<Me>('/me', { signal: withTimeout(timeoutMs, signal) }),
      staleTime: 0,
      retry: false,
      networkMode: 'always',
    });
    return { status: 'authenticated', me };
  } catch (error) {
    // A sessão mudou durante a abertura (um login concorrente): ele decide o status.
    if (error instanceof SessionChangedError) return { status: 'anonymous' };
    if (error instanceof ApiRequestError && error.status === 401) {
      // Só limpa o token se nada mudou desde o início (um login concorrente prevalece).
      if (getSessionGeneration() === startedAt) setAccessToken(null);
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
export function AuthProvider({
  children,
  startupTimeoutMs = STARTUP_TIMEOUT_MS,
}: {
  children: ReactNode;
  /** Só para testes: o padrão é `STARTUP_TIMEOUT_MS`. */
  startupTimeoutMs?: number;
}) {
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
    void bootstrap(client, startupTimeoutMs).then((result) => {
      if (active) finishBootstrap(result);
    });
    return () => {
      active = false;
    };
  }, [isRestoring, client, startupTimeoutMs]);

  // Durante o logout, o próprio logout decide quando ir para o login.
  useEffect(
    () => onSessionExpired(() => setStatus((s) => (s === 'signing-out' ? s : 'anonymous'))),
    [],
  );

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
    requestPersistentStorage();
  };

  const logout = async () => {
    try {
      await apiFetch<void>('/auth/logout', { method: 'POST' });
    } catch {
      // Sem rede (ou sessão já encerrada no servidor): sai deste aparelho mesmo assim.
    }
    setAccessToken(null);
    // As telas protegidas saem já (sem ir para o login), para não buscarem de novo durante a limpeza;
    // o login só aparece depois de o cache e o IndexedDB serem apagados.
    flushSync(() => setStatus('signing-out'));
    try {
      await clearLocalData(client);
    } catch {
      // IndexedDB bloqueado ou indisponível (modo privado): o cache em memória já foi limpo e
      // o próximo login de outro usuário limpa de novo (`rememberUser`). Sai mesmo assim.
    } finally {
      setStatus('anonymous');
      await navigate('/login', { replace: true });
    }
  };

  return (
    <AuthContext value={{ status, me: status === 'authenticated' ? me : undefined, login, logout }}>
      {children}
    </AuthContext>
  );
}
