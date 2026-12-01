import { resolve } from 'node:path';
import type { FoodDetail, FoodListItem } from '@vega/domain';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AccountService } from '../src/account/account.service.js';
import { LoginAttemptsService } from '../src/auth/login-attempts.service.js';
import { seedTaco } from '../src/catalog/taco/seed.js';
import { createTestApp } from './support/app.js';
import { resetDb } from './support/db.js';

const PASSWORD = 'senha-forte-123';
const fixtures = resolve(__dirname, 'fixtures/taco-mini');
const FEIJAO = 'Feijão, carioca, cozido';

describe('/api/v1/foods', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>;
  let tokenA: string;
  let tokenB: string;

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const search = async (query: Record<string, string>, token = tokenA) => {
    const res = await ctx.http.get('/api/v1/foods').query(query).set(auth(token));
    expect(res.status).toBe(200);
    return res.body as FoodListItem[];
  };
  const names = (items: FoodListItem[]) => items.map((f) => f.name);
  const tacoId = async (name: string) =>
    (await ctx.prisma.food.findFirstOrThrow({ where: { source: 'taco', name } })).id;
  const favorite = (id: string, token = tokenA) =>
    ctx.http.put(`/api/v1/foods/${id}/favorite`).set(auth(token));
  const ownFood = {
    name: 'Bolo da vó',
    emoji: '🍰',
    kcal: 350.04,
    carbG: 50.06,
    proteinG: 6,
    fatG: 12.34,
    fiberG: 1.25,
    nutrients: { sodium: 120 },
  };

  const cleanTaco = async () => {
    await ctx.prisma.$executeRawUnsafe('TRUNCATE TABLE entries, favorites');
    await ctx.prisma.$executeRawUnsafe("DELETE FROM foods WHERE source = 'taco'");
  };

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
    await cleanTaco();
    await seedTaco(ctx.prisma, fixtures);
  });

  beforeEach(async () => {
    await resetDb(ctx.prisma);
    ctx.app.get(LoginAttemptsService).clear();
    tokenA = await createAndLogin('a@vega.test');
    tokenB = await createAndLogin('b@vega.test');
  });

  afterAll(async () => {
    await resetDb(ctx.prisma);
    await cleanTaco();
    await ctx.app.close();
  });

  it('exige autenticação', async () => {
    expect((await ctx.http.get('/api/v1/foods?q=feijao')).status).toBe(401);
  });

  it('"feijao" e "fejão" encontram o feijão; "banana" não traz o feijão', async () => {
    expect(names(await search({ q: 'feijao' }))).toContain(FEIJAO);
    expect(names(await search({ q: 'fejão' }))).toContain(FEIJAO);
    const bananas = names(await search({ q: 'banana' }));
    expect(bananas).toContain('Banana, prata, crua');
    expect(bananas).not.toContain(FEIJAO);
  });

  it('devolve o formato de lista com kcal numérica', async () => {
    const [item] = await search({ q: 'arroz' });
    expect(item).toEqual({
      id: expect.any(String),
      name: 'Arroz, integral, cozido',
      emoji: '🍚',
      kcal: 124,
      isFavorite: false,
      isOwn: false,
    });
  });

  it('caracteres especiais respondem 200; q curto sem favoritos devolve []', async () => {
    for (const q of ['%', '_', "a'b", '\\']) await search({ q });
    // Curingas do LIKE são escapados: não casam com tudo.
    for (const q of ['%%', '__', '\\\\', 'a%z']) expect(await search({ q })).toEqual([]);
    expect(await search({ q: 'a' })).toEqual([]);
    expect(await search({})).toEqual([]);
  });

  it('limit inválido: 400', async () => {
    const res = await ctx.http.get('/api/v1/foods?q=arroz&limit=51').set(auth(tokenA));
    expect(res.status).toBe(400);
  });

  it('favorites=true sem q lista todos os favoritos; com q filtra os favoritos', async () => {
    const arroz = await tacoId('Arroz, integral, cozido');
    const banana = await tacoId('Banana, prata, crua');
    expect((await favorite(arroz)).status).toBe(204);
    expect((await favorite(banana)).status).toBe(204);
    const all = await search({ favorites: 'true' });
    expect(names(all).sort()).toEqual(['Arroz, integral, cozido', 'Banana, prata, crua']);
    expect(all.every((f) => f.isFavorite)).toBe(true);
    expect(names(await search({ favorites: 'true', q: 'banana' }))).toEqual(['Banana, prata, crua']);
    // Favoritos de A não vazam para B.
    expect(await search({ favorites: 'true' }, tokenB)).toEqual([]);
  });

  it('favorito vem primeiro, com isFavorite: true', async () => {
    const arroz = await tacoId('Arroz, integral, cozido');
    await favorite(arroz);
    const results = await search({ q: 'cozido' });
    expect(results.length).toBeGreaterThan(1);
    expect(results[0]).toMatchObject({ name: 'Arroz, integral, cozido', isFavorite: true });
    expect(results.slice(1).every((f) => !f.isFavorite)).toBe(true);
  });

  it('PUT /favorite é idempotente; DELETE /favorite remove (também idempotente)', async () => {
    const arroz = await tacoId('Arroz, integral, cozido');
    expect((await favorite(arroz)).status).toBe(204);
    expect((await favorite(arroz)).status).toBe(204);
    expect(await ctx.prisma.favorite.count({ where: { foodId: arroz } })).toBe(1);
    const del = () => ctx.http.delete(`/api/v1/foods/${arroz}/favorite`).set(auth(tokenA));
    expect((await del()).status).toBe(204);
    expect((await del()).status).toBe(204);
    expect(await ctx.prisma.favorite.count({ where: { foodId: arroz } })).toBe(0);
  });

  it('favoritar alimento inexistente ou de outro usuário: 404', async () => {
    expect((await favorite('00000000-0000-4000-8000-000000000000')).status).toBe(404);
    const created = await ctx.http.post('/api/v1/foods').set(auth(tokenA)).send(ownFood);
    expect((await favorite(created.body.id, tokenB)).status).toBe(404);
  });

  it('POST cria alimento próprio arredondado; aparece para A com isOwn e não para B', async () => {
    const res = await ctx.http.post('/api/v1/foods').set(auth(tokenA)).send(ownFood);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      name: 'Bolo da vó',
      emoji: '🍰',
      kcal: 350,
      carbG: 50.1,
      proteinG: 6,
      fatG: 12.3,
      fiberG: 1.3,
      nutrients: { sodium: 120 },
      source: 'user',
      category: null,
      isOwn: true,
      isFavorite: false,
    });
    const row = await ctx.prisma.food.findUniqueOrThrow({ where: { id: res.body.id } });
    expect(row.source).toBe('user');
    expect(row.externalId).toBeNull();

    const forA = await search({ q: 'bolo da vo' });
    expect(forA).toEqual([expect.objectContaining({ id: res.body.id, isOwn: true })]);
    expect(await search({ q: 'bolo da vo' }, tokenB)).toEqual([]);
    expect((await ctx.http.get(`/api/v1/foods/${res.body.id}`).set(auth(tokenB))).status).toBe(404);
  });

  it('POST inválido: 400', async () => {
    const res = await ctx.http.post('/api/v1/foods').set(auth(tokenA)).send({ ...ownFood, emoji: '' });
    expect(res.status).toBe(400);
  });

  it('POST com valores por 100 g acima do limite: 400 VALIDATION', async () => {
    for (const over of [{ kcal: 901 }, { fatG: 101 }]) {
      const res = await ctx.http.post('/api/v1/foods').set(auth(tokenA)).send({ ...ownFood, ...over });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION');
    }
  });

  it('GET /foods/:id devolve o detalhe da TACO', async () => {
    const id = await tacoId('Arroz, integral, cozido');
    const res = await ctx.http.get(`/api/v1/foods/${id}`).set(auth(tokenA));
    expect(res.status).toBe(200);
    const detail = res.body as FoodDetail;
    expect(detail).toMatchObject({
      id,
      kcal: 124,
      fiberG: 2.7,
      source: 'taco',
      category: 'Cereais e derivados',
      isOwn: false,
      isFavorite: false,
    });
    expect(detail.nutrients.sodium).toBe(1);
    expect(Object.values(detail.nutrients).every((v) => typeof v === 'number')).toBe(true);
  });

  it('PATCH atualiza o próprio; na TACO: 403; no de outro usuário: 404', async () => {
    const created = await ctx.http.post('/api/v1/foods').set(auth(tokenA)).send(ownFood);
    const patch = (id: string, token = tokenA) =>
      ctx.http.patch(`/api/v1/foods/${id}`).set(auth(token)).send({ ...ownFood, name: 'Bolo novo', kcal: 300 });
    const ok = await patch(created.body.id);
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ id: created.body.id, name: 'Bolo novo', kcal: 300 });

    const taco = await patch(await tacoId('Arroz, integral, cozido'));
    expect(taco.status).toBe(403);
    expect(taco.body.error.code).toBe('FORBIDDEN');
    expect((await patch(created.body.id, tokenB)).status).toBe(404);
  });

  it('DELETE na TACO: 403; no de outro usuário: 404', async () => {
    const arroz = await tacoId('Arroz, integral, cozido');
    expect((await ctx.http.delete(`/api/v1/foods/${arroz}`).set(auth(tokenA))).status).toBe(403);
    const created = await ctx.http.post('/api/v1/foods').set(auth(tokenA)).send(ownFood);
    expect((await ctx.http.delete(`/api/v1/foods/${created.body.id}`).set(auth(tokenB))).status).toBe(404);
  });

  it('DELETE de alimento próprio favoritado: some da busca e dos favoritos; GET responde 404', async () => {
    const created = await ctx.http.post('/api/v1/foods').set(auth(tokenA)).send(ownFood);
    const id = created.body.id as string;
    await favorite(id);
    expect(names(await search({ favorites: 'true' }))).toContain('Bolo da vó');

    expect((await ctx.http.delete(`/api/v1/foods/${id}`).set(auth(tokenA))).status).toBe(204);
    expect(await search({ q: 'bolo' })).toEqual([]);
    expect(await search({ favorites: 'true' })).toEqual([]);
    expect(await ctx.prisma.favorite.count({ where: { foodId: id } })).toBe(0);
    expect((await ctx.http.get(`/api/v1/foods/${id}`).set(auth(tokenA))).status).toBe(404);
    expect((await favorite(id)).status).toBe(404);
    const row = await ctx.prisma.food.findUniqueOrThrow({ where: { id } });
    expect(row.deletedAt).toBeInstanceOf(Date);
  });

  it('emoji-suggestion?name=Banana prata devolve 🍌; nome ausente: 400', async () => {
    const res = await ctx.http
      .get('/api/v1/foods/emoji-suggestion')
      .query({ name: 'Banana prata' })
      .set(auth(tokenA));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ emoji: '🍌' });
    expect((await ctx.http.get('/api/v1/foods/emoji-suggestion').set(auth(tokenA))).status).toBe(400);
  });
});
