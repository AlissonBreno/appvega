import type { LoginBody, Me } from '@vega/domain';
import { createContext, useContext } from 'react';

/**
 * `loading`: decidindo a sessão (cache sendo restaurado, refresh e `/me` em andamento).
 * `authenticated`: com sessão, ou aberto sem rede com o usuário no cache (só leitura).
 * `signing-out`: logout em andamento (apagando os dados locais); nenhuma tela protegida aparece.
 * `anonymous`: sem sessão; as rotas protegidas levam ao login.
 */
export type AuthStatus = 'loading' | 'authenticated' | 'signing-out' | 'anonymous';

export type AuthContextValue = {
  status: AuthStatus;
  me: Me | undefined;
  /** Entra e aplica o tema da conta. Lança `ApiRequestError` (401, 429) ou `NetworkError`. */
  login: (body: LoginBody) => Promise<void>;
  /** Encerra a sessão no servidor (mesmo sem rede), apaga os dados locais e vai para o login. */
  logout: () => Promise<void>;
};

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth precisa estar dentro de <AuthProvider>');
  return value;
}
