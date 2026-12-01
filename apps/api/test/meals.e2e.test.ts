import type { Meal } from '@vega/domain';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AccountService } from '../src/account/account.service.js';
import { LoginAttemptsService } from '../src/auth/login-attempts.service.js';
import { createTestApp } from './support/app.js';
import { resetDb } from './support/db.js';

const PASSWORD = 'senha-forte-123';

describe('/api/v1/meals', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>;
  let tokenA: string;
  let tokenB: string;

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const list = async (query = '', token = tokenA) =>
    (await ctx.http.get(`/api/v1/meals${query}`).set(auth(token))).body as Meal[];
  const create = (name: string, token = tokenA) =>
    ctx.http.post('/api/v1/meals').set(auth(token)).send({ name, emoji: '🍽️' });

  const createAndLogin = async (email: string) => {
    await ctx.app
      .get(AccountService)
      .createUserWithDefaults({ email, name: 'Ana', password: PASSWORD, today: '2026-11-30' });
    const res = await ctx.http
      .post('/api/v1/auth/login')
      .set('x-forwarded-for', '203.0.113.10')
      .send({ email, password: PASSWORD });
    return (res.body as { accessToken: string }).accessToken;
  };

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  beforeEach(async () => {
    await resetDb(ctx.prisma);
    ctx.app.get(LoginAttemptsService).clear();
    tokenA = await createAndLogin('a@vega.test');
    tokenB = await createAndLogin('b@vega.test');
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  it('lista as ativas em ordem e exige autenticação', async () => {
    const meals = await list();
    expect(meals.map((m) => m.position)).toEqual([0, 1, 2, 3]);
    expect(meals.every((m) => !m.archived)).toBe(true);
    expect((await ctx.http.get('/api/v1/meals')).status).toBe(401);
  });

  it('cria no fim da lista', async () => {
    const res = await create('  Ceia ');
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ name: 'Ceia', position: 4, archived: false });
  });

  it('11ª refeição ativa: 422', async () => {
    for (let i = 0; i < 6; i++) expect((await create(`Extra ${i}`)).status).toBe(201);
    const res = await create('Extra 7');
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('UNPROCESSABLE');
  });

  it('nome duplicado entre ativas (sem diferenciar caixa): 409', async () => {
    const [first] = await list();
    const res = await create(first!.name.toLowerCase());
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CONFLICT');
  });

  it('renomear para o nome de outra ativa: 409; renomear/trocar emoji ok', async () => {
    const [a, b] = await list();
    const clash = await ctx.http
      .patch(`/api/v1/meals/${b!.id}`)
      .set(auth(tokenA))
      .send({ name: a!.name.toUpperCase() });
    expect(clash.status).toBe(409);
    const ok = await ctx.http
      .patch(`/api/v1/meals/${b!.id}`)
      .set(auth(tokenA))
      .send({ name: 'Novo nome', emoji: '🥑' });
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ id: b!.id, name: 'Novo nome', emoji: '🥑' });
    const same = await ctx.http
      .patch(`/api/v1/meals/${b!.id}`)
      .set(auth(tokenA))
      .send({ name: 'Novo nome' });
    expect(same.status).toBe(200);
  });

  it('arquivar a única ativa: 422; arquivar e listar arquivadas', async () => {
    const meals = await list();
    for (const m of meals.slice(1)) {
      const r = await ctx.http.post(`/api/v1/meals/${m.id}/archive`).set(auth(tokenA));
      expect(r.status).toBe(200);
      expect(r.body.archived).toBe(true);
    }
    const last = await ctx.http.post(`/api/v1/meals/${meals[0]!.id}/archive`).set(auth(tokenA));
    expect(last.status).toBe(422);
    expect(await list()).toHaveLength(1);
    expect(await list('?archived=true')).toHaveLength(3);
  });

  it('PUT /meals/order: 400 se não for exatamente o conjunto das ativas; aplica a nova ordem', async () => {
    const meals = await list();
    const ids = meals.map((m) => m.id);
    const put = (body: object) =>
      ctx.http.put('/api/v1/meals/order').set(auth(tokenA)).send(body);
    expect((await put({ ids: ids.slice(1) })).status).toBe(400);
    expect((await put({ ids: [...ids, ids[0]] })).status).toBe(400);
    expect((await put({ ids: [ids[0], ids[0], ids[1], ids[2]] })).status).toBe(400);
    const otherUser = (await list('', tokenB)).map((m) => m.id);
    expect((await put({ ids: otherUser })).status).toBe(400);
    const reversed = [...ids].reverse();
    const res = await put({ ids: reversed });
    expect(res.status).toBe(200);
    expect((await list()).map((m) => m.id)).toEqual(reversed);
    expect((await list()).map((m) => m.position)).toEqual([0, 1, 2, 3]);
  });

  it('reativar: vai para o fim; 10 ativas: 422; nome já ativo: 409', async () => {
    const meals = await list();
    const first = meals[0]!;
    await ctx.http.post(`/api/v1/meals/${first.id}/archive`).set(auth(tokenA));
    const restored = await ctx.http.post(`/api/v1/meals/${first.id}/restore`).set(auth(tokenA));
    expect(restored.status).toBe(200);
    expect(restored.body).toMatchObject({ archived: false, position: 4 });
    expect((await list()).at(-1)!.id).toBe(first.id);

    // nome já existente nas ativas
    await ctx.http.post(`/api/v1/meals/${first.id}/archive`).set(auth(tokenA));
    expect((await create(first.name)).status).toBe(201);
    const clash = await ctx.http.post(`/api/v1/meals/${first.id}/restore`).set(auth(tokenA));
    expect(clash.status).toBe(409);

    // 10 ativas
    await ctx.http
      .patch(`/api/v1/meals/${(await list()).at(-1)!.id}`)
      .set(auth(tokenA))
      .send({ name: 'Outro nome' });
    while ((await list()).length < 10) {
      expect((await create(`N ${(await list()).length}`)).status).toBe(201);
    }
    const full = await ctx.http.post(`/api/v1/meals/${first.id}/restore`).set(auth(tokenA));
    expect(full.status).toBe(422);
  });

  it('refeição de outro usuário: 404 em patch, archive e restore', async () => {
    const [a] = await list();
    const p = await ctx.http
      .patch(`/api/v1/meals/${a!.id}`)
      .set(auth(tokenB))
      .send({ name: 'Invasão' });
    expect(p.status).toBe(404);
    expect(p.body.error.code).toBe('NOT_FOUND');
    expect((await ctx.http.post(`/api/v1/meals/${a!.id}/archive`).set(auth(tokenB))).status).toBe(404);
    expect((await ctx.http.post(`/api/v1/meals/${a!.id}/restore`).set(auth(tokenB))).status).toBe(404);
    expect((await list()).find((m) => m.id === a!.id)!.name).toBe(a!.name);
  });

  it('3 criações paralelas com 9 ativas: só 1 passa', async () => {
    for (let i = 0; i < 5; i++) await create(`Extra ${i}`);
    expect(await list()).toHaveLength(9);
    const results = await Promise.all(['P1', 'P2', 'P3'].map((n) => create(n)));
    expect(results.map((r) => r.status).sort()).toEqual([201, 422, 422]);
    const meals = await list();
    expect(meals).toHaveLength(10);
    expect(meals.map((m) => m.position)).toEqual([...Array(10).keys()]);
  });
});
