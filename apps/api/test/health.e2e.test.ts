import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createTestApp } from './support/app.js';

const packageVersion = (
  JSON.parse(readFileSync(resolve(__dirname, '../package.json'), 'utf8')) as {
    version: string;
  }
).version;

describe('GET /api/v1/health', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>;

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  it('responde 200 com status ok e a versão do package.json', async () => {
    const res = await ctx.http.get('/api/v1/health');

    expect(res.status).toBe(200);
    expect(packageVersion).toBe('1.1.0');
    expect(res.body).toEqual({ status: 'ok', version: packageVersion });
  });

  it('responde 503 quando o banco não responde', async () => {
    vi.spyOn(ctx.prisma, '$queryRaw').mockRejectedValueOnce(new Error('connection refused'));

    const res = await ctx.http.get('/api/v1/health');

    expect(res.status).toBe(503);
    expect(res.body).toEqual({ status: 'unavailable', version: packageVersion });
  });

  it('envia cache-control no-store e os cabeçalhos do helmet', async () => {
    const res = await ctx.http.get('/api/v1/health');

    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('recusa corpo JSON acima de 100 KB com 413', async () => {
    const body = JSON.stringify({ data: 'x'.repeat(150 * 1024) });

    const res = await ctx.http
      .post('/api/v1/health')
      .set('content-type', 'application/json')
      .send(body);

    expect(res.status).toBe(413);
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('envia cache-control no-store também em rotas inexistentes (404)', async () => {
    const res = await ctx.http.get('/api/v1/does-not-exist');

    expect(res.status).toBe(404);
    expect(res.headers['cache-control']).toBe('no-store');
  });
});
