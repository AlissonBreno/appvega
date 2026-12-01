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

/**
 * `fetch` da API: prefixa `/api/v1`, envia cookies da mesma origem e lança `ApiRequestError` ou
 * `NetworkError`. Um `AbortError` (cancelamento do TanStack Query) é relançado como veio.
 * A sessão (token e refresh) entra na Task 18. Respostas não são validadas com zod aqui, para
 * manter o zod fora do pacote inicial: os tipos vêm dos contratos do `@vega/domain`.
 */
export async function apiFetch<T>(path: string, init: ApiInit = {}): Promise<T> {
  const { json, headers: initHeaders, ...rest } = init;
  const headers = new Headers(initHeaders);
  headers.set('Accept', 'application/json');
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
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    if (init.signal?.aborted) throw error;
    throw new NetworkError({ cause: error });
  }

  if (!res.ok) throw await toApiError(res);
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}
