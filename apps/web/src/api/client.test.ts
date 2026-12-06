import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { deferred } from '~/test/query';
import { server } from '~/test/server';
import {
  apiFetch,
  ApiRequestError,
  NetworkError,
  onSessionExpired,
  SessionChangedError,
  setAccessToken,
} from './client';

const unauthorized = () =>
  HttpResponse.json(
    { error: { code: 'UNAUTHORIZED', message: 'Sessão inválida' } },
    { status: 401 },
  );

/** GET /me que só aceita o token `novo`; conta as chamadas e os tokens recebidos. */
function meAcceptingOnly(token: string) {
  const seen: (string | null)[] = [];
  server.use(
    http.get('*/api/v1/me', ({ request }) => {
      const auth = request.headers.get('Authorization');
      seen.push(auth);
      return auth === `Bearer ${token}` ? HttpResponse.json({ ok: true }) : unauthorized();
    }),
  );
  return seen;
}

function refreshReturning(response: () => Response) {
  let calls = 0;
  server.use(
    http.post('*/api/v1/auth/refresh', async () => {
      calls++;
      // Segura a resposta um pouco para as chamadas simultâneas chegarem antes dela.
      await new Promise((resolve) => setTimeout(resolve, 20));
      return response();
    }),
  );
  return () => calls;
}

afterEach(() => setAccessToken(null));

describe('apiFetch com sessão', () => {
  it('envia o token em Authorization: Bearer', async () => {
    const seen = meAcceptingOnly('abc');
    setAccessToken('abc');
    await expect(apiFetch('/me')).resolves.toEqual({ ok: true });
    expect(seen).toEqual(['Bearer abc']);
  });

  it('401 seguido de refresh 200 e nova tentativa 200: resolve, com um único refresh', async () => {
    const seen = meAcceptingOnly('novo');
    const refreshes = refreshReturning(() => HttpResponse.json({ accessToken: 'novo' }));
    setAccessToken('velho');

    await expect(apiFetch('/me')).resolves.toEqual({ ok: true });
    expect(refreshes()).toBe(1);
    expect(seen).toEqual(['Bearer velho', 'Bearer novo']);
  });

  it('duas chamadas simultâneas recebendo 401 fazem um único POST /auth/refresh', async () => {
    meAcceptingOnly('novo');
    const refreshes = refreshReturning(() => HttpResponse.json({ accessToken: 'novo' }));
    setAccessToken('velho');

    const results = await Promise.all([apiFetch('/me'), apiFetch('/me')]);
    expect(results).toEqual([{ ok: true }, { ok: true }]);
    expect(refreshes()).toBe(1);
  });

  it('refresh respondendo 401: onSessionExpired é chamado e a chamada falha com 401', async () => {
    meAcceptingOnly('novo');
    refreshReturning(unauthorized);
    const expired = vi.fn();
    const unsubscribe = onSessionExpired(expired);
    setAccessToken('velho');

    const error = await apiFetch('/me').catch((e: unknown) => e);
    unsubscribe();
    expect(error).toBeInstanceOf(ApiRequestError);
    expect(error).toMatchObject({ status: 401 });
    expect(expired).toHaveBeenCalledTimes(1);
  });

  it('um segundo 401 depois de renovar chama onSessionExpired', async () => {
    meAcceptingOnly('nenhum');
    const refreshes = refreshReturning(() => HttpResponse.json({ accessToken: 'novo' }));
    const expired = vi.fn();
    const unsubscribe = onSessionExpired(expired);
    setAccessToken('velho');

    await expect(apiFetch('/me')).rejects.toMatchObject({ status: 401 });
    unsubscribe();
    expect(refreshes()).toBe(1);
    expect(expired).toHaveBeenCalledTimes(1);
  });

  it.each(['/auth/login', '/auth/logout'])('um 401 em %s não dispara refresh', async (path) => {
    server.use(http.post(`*/api/v1${path}`, unauthorized));
    const refreshes = refreshReturning(() => HttpResponse.json({ accessToken: 'novo' }));

    await expect(apiFetch(path, { method: 'POST', json: {} })).rejects.toMatchObject({
      status: 401,
    });
    expect(refreshes()).toBe(0);
  });

  it('um refresh que termina depois do logout não devolve o token à memória', async () => {
    const seen = meAcceptingOnly('novo');
    const gate = deferred();
    let refreshes = 0;
    server.use(
      http.post('*/api/v1/auth/refresh', async () => {
        refreshes++;
        await gate.promise;
        return HttpResponse.json({ accessToken: 'novo' });
      }),
    );
    const pings: (string | null)[] = [];
    server.use(
      http.get('*/api/v1/ping', ({ request }) => {
        pings.push(request.headers.get('Authorization'));
        return HttpResponse.json({ ok: true });
      }),
    );
    setAccessToken('velho');

    const expired = vi.fn();
    const unsubscribe = onSessionExpired(expired);
    const pending = apiFetch('/me').catch((e: unknown) => e);
    await vi.waitFor(() => expect(refreshes).toBe(1));
    setAccessToken(null); // logout enquanto o refresh está em andamento
    gate.resolve();

    // Refresh descartado: a chamada falha sem dar a sessão (já trocada) como expirada.
    expect(await pending).toBeInstanceOf(SessionChangedError);
    unsubscribe();
    expect(expired).not.toHaveBeenCalled();
    expect(seen).not.toContain('Bearer novo');
    await apiFetch('/ping');
    expect(pings).toEqual([null]);
  });

  it('um tempo esgotado (TimeoutError) vira NetworkError', async () => {
    server.use(http.get('*/api/v1/lento', () => new Promise<Response>(() => {})));
    const error = await apiFetch('/lento', { signal: AbortSignal.timeout(30) }).catch(
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(NetworkError);
  });
});
