import type { ApiError, ApiErrorCode } from '@vega/domain';

/** Prefixo de todas as rotas da API. */
export const API_BASE = '/api/v1';

/** Resposta de erro da API (`{error:{code,message,fields?}}`), com o status HTTP. */
export class ApiRequestError extends Error {
  override readonly name = 'ApiRequestError';
  constructor(
    readonly status: number,
    readonly code: ApiErrorCode,
    message: string,
    readonly fields?: Record<string, string>,
  ) {
    super(message);
  }
}

/** A requisição nem chegou a uma resposta HTTP (sem rede, DNS, CORS...). */
export class NetworkError extends Error {
  override readonly name = 'NetworkError';
  constructor(options?: { cause?: unknown }) {
    super('Sem conexão com o servidor', options);
  }
}

/**
 * Um refresh terminou depois de a sessão mudar (logout ou novo login): o token dele foi
 * descartado. Não é um 401: a sessão atual continua valendo e não é dada como expirada.
 */
export class SessionChangedError extends Error {
  override readonly name = 'SessionChangedError';
  constructor() {
    super('A sessão mudou durante a renovação');
  }
}

export type ApiInit = Omit<RequestInit, 'body'> & {
  /** Corpo serializado como JSON (com `Content-Type: application/json`). */
  json?: unknown;
};

const codeForStatus = (status: number): ApiErrorCode => {
  if (status === 401) return 'UNAUTHORIZED';
  if (status === 403) return 'FORBIDDEN';
  if (status === 404) return 'NOT_FOUND';
  if (status === 409) return 'CONFLICT';
  if (status === 422) return 'UNPROCESSABLE';
  if (status === 429) return 'TOO_MANY_REQUESTS';
  if (status === 400) return 'VALIDATION';
  return 'INTERNAL';
};

async function toApiError(res: Response): Promise<ApiRequestError> {
  try {
    const body = (await res.json()) as Partial<ApiError>;
    if (body.error && typeof body.error.message === 'string') {
      const { code, message, fields } = body.error;
      return new ApiRequestError(res.status, code ?? codeForStatus(res.status), message, fields);
    }
  } catch {
    // corpo vazio ou não-JSON: cai na mensagem genérica abaixo
  }
  return new ApiRequestError(res.status, codeForStatus(res.status), `Erro ${res.status}`);
}

/** Rotas da sessão: um 401 nelas é a resposta final, sem renovação nem nova tentativa. */
const SESSION_PATHS = new Set(['/auth/login', '/auth/refresh', '/auth/logout']);

/** Token de acesso: só na memória desta aba, nunca em storage (spec §8 e §11.1). */
let accessToken: string | null = null;

/**
 * Geração da sessão: muda a cada `setAccessToken` (login, logout) e quando a sessão expira.
 * Um refresh iniciado numa geração anterior é descartado: não devolve à memória um token depois
 * de um logout, nem troca o token de um login feito enquanto ele estava em andamento.
 */
let generation = 0;

export function setAccessToken(token: string | null): void {
  generation++;
  accessToken = token;
}

/** Geração atual da sessão (ver `setAccessToken`). */
export const getSessionGeneration = (): number => generation;

const sessionExpiredListeners = new Set<() => void>();

/** Avisa quando a sessão acabou (o refresh respondeu 401). Devolve a função que cancela o aviso. */
export function onSessionExpired(listener: () => void): () => void {
  sessionExpiredListeners.add(listener);
  return () => {
    sessionExpiredListeners.delete(listener);
  };
}

function expireSession(): void {
  setAccessToken(null);
  for (const listener of sessionExpiredListeners) listener();
}

/**
 * Sinal que aborta depois de `ms` (com `TimeoutError`, que o `apiFetch` trata como falta de rede)
 * ou quando `signal` abortar. Sem `AbortSignal.any` (Safari < 17.4), combina à mão.
 */
export function withTimeout(ms: number, signal?: AbortSignal): AbortSignal {
  const timeout = AbortSignal.timeout(ms);
  if (!signal) return timeout;
  if (typeof AbortSignal.any === 'function') return AbortSignal.any([signal, timeout]);
  const controller = new AbortController();
  const forward = (source: AbortSignal) => () => controller.abort(source.reason);
  for (const source of [signal, timeout]) {
    if (source.aborted) controller.abort(source.reason);
    else source.addEventListener('abort', forward(source), { once: true });
  }
  return controller.signal;
}

let refreshing: Promise<void> | null = null;

/**
 * Renova o token de acesso pelo cookie de refresh. Uma só renovação em andamento por aba: quem
 * chama durante uma renovação recebe a mesma promise (o servidor gira o refresh token a cada uso).
 * O `signal` (por exemplo, um tempo limite) vale para a renovação que esta chamada iniciar.
 * Lança `ApiRequestError` (401: sem sessão), `NetworkError` ou `SessionChangedError` (a sessão
 * mudou durante a renovação e o token novo foi descartado).
 */
export function refreshOnce(signal?: AbortSignal): Promise<void> {
  if (refreshing) return refreshing;
  const startedAt = generation;
  refreshing = request<{ accessToken: string }>('/auth/refresh', { method: 'POST', signal }, null)
    .then((body) => {
      // Logout ou login durante a renovação: o token novo não vale mais para esta aba.
      if (generation !== startedAt) {
        throw new SessionChangedError();
      }
      accessToken = body.accessToken;
    })
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

// Pelo nome, e não por `instanceof DOMException`: o erro pode vir de outro realm (ex.: jsdom).
const isTimeout = (reason: unknown): boolean =>
  typeof reason === 'object' && reason !== null && 'name' in reason && reason.name === 'TimeoutError';

async function request<T>(path: string, init: ApiInit, token: string | null): Promise<T> {
  const { json, headers: initHeaders, ...rest } = init;
  const headers = new Headers(initHeaders);
  headers.set('Accept', 'application/json');
  if (token) headers.set('Authorization', `Bearer ${token}`);
  let body: string | undefined;
  if (json !== undefined) {
    headers.set('Content-Type', 'application/json');
    body = JSON.stringify(json);
  }

  let res: Response;
  try {
    res = await fetch(new URL(`${API_BASE}${path}`, window.location.origin), {
      ...rest,
      headers,
      body,
      credentials: 'same-origin',
    });
  } catch (error) {
    // Tempo esgotado conta como falta de rede; um cancelamento é relançado como veio.
    if (isTimeout(error) || (init.signal?.aborted && isTimeout(init.signal.reason))) {
      throw new NetworkError({ cause: error });
    }
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    if (init.signal?.aborted) throw error;
    throw new NetworkError({ cause: error });
  }

  if (!res.ok) throw await toApiError(res);
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

const isUnauthorized = (error: unknown): error is ApiRequestError =>
  error instanceof ApiRequestError && error.status === 401;

/**
 * `fetch` da API: prefixa `/api/v1`, envia cookies da mesma origem e o token em
 * `Authorization: Bearer`, e lança `ApiRequestError` ou `NetworkError`. Um `AbortError`
 * (cancelamento do TanStack Query) é relançado como veio.
 *
 * Num 401 (fora das rotas da sessão), renova o token uma vez (`refreshOnce`) e repete a chamada
 * uma vez. Se o refresh ou a nova tentativa responderem 401, a sessão acabou: `onSessionExpired`.
 * Respostas não são validadas com zod aqui, para manter o zod fora do pacote inicial: os tipos
 * vêm dos contratos do `@vega/domain`.
 */
export async function apiFetch<T>(path: string, init: ApiInit = {}): Promise<T> {
  const sent = accessToken;
  try {
    return await request<T>(path, init, sent);
  } catch (error) {
    if (!isUnauthorized(error) || SESSION_PATHS.has(path.split('?')[0] ?? path)) throw error;
  }

  // Só expira a sessão em que o 401 aconteceu: se um login (ou logout) a trocou nesse meio tempo,
  // o 401 é da sessão antiga e a atual continua valendo.
  const expireIfUnchanged = (error: unknown, startedAt: number) => {
    if (isUnauthorized(error) && generation === startedAt) expireSession();
  };

  // Outra chamada pode já ter renovado o token depois que esta saiu: aí só repete.
  if (accessToken === sent) {
    const startedAt = generation;
    try {
      await refreshOnce();
    } catch (error) {
      expireIfUnchanged(error, startedAt);
      throw error;
    }
  }

  const retriedAt = generation;
  try {
    return await request<T>(path, init, accessToken);
  } catch (error) {
    expireIfUnchanged(error, retriedAt);
    throw error;
  }
}
