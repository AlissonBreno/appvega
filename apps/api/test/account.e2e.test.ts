import { DEFAULT_GOALS, DEFAULT_MEALS, MeSchema } from '@vega/domain';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AccountService } from '../src/account/account.service.js';
import { ApiException } from '../src/common/api-exception.js';
import { createTestApp } from './support/app.js';
import { resetDb } from './support/db.js';

const TODAY = '2026-11-30';
const PASSWORD = 'senha-forte-123';

describe('AccountService.createUserWithDefaults', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>;
  let account: AccountService;

  const create = (email: string) =>
    account.createUserWithDefaults({ email, name: 'Ana', password: PASSWORD, today: TODAY });

  beforeAll(async () => {
    ctx = await createTestApp();
    account = ctx.app.get(AccountService);
  });

  beforeEach(async () => {
    await resetDb(ctx.prisma);
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  it('cria o usuário, as 4 refeições padrão e a meta padrão', async () => {
    const me = await create('ana@vega.test');

    expect(MeSchema.parse(me)).toMatchObject({
      email: 'ana@vega.test',
      name: 'Ana',
      latestWeight: null,
    });
    const meals = await ctx.prisma.meal.findMany({
      where: { userId: me.id },
      orderBy: { position: 'asc' },
    });
    expect(meals.map(({ name, emoji, position, archivedAt }) => ({ name, emoji, position, archivedAt }))).toEqual(
      DEFAULT_MEALS.map((meal, position) => ({ ...meal, position, archivedAt: null })),
    );
    const goals = await ctx.prisma.goal.findMany({ where: { userId: me.id } });
    expect(goals).toHaveLength(1);
    expect(goals[0]).toMatchObject({ kcal: DEFAULT_GOALS.kcal, source: 'manual' });
    expect(goals[0]?.effectiveFrom.toISOString().slice(0, 10)).toBe(TODAY);
    expect(goals[0]?.carbG.toNumber()).toBe(DEFAULT_GOALS.carbG);
    expect(goals[0]?.proteinG.toNumber()).toBe(DEFAULT_GOALS.proteinG);
    expect(goals[0]?.fatG.toNumber()).toBe(DEFAULT_GOALS.fatG);
  });

  it('e-mail repetido, mesmo com outra capitalização, dá conflito e não cria nada a mais', async () => {
    await create('ana@vega.test');

    const error = await create('ANA@Vega.Test').catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiException);
    expect((error as ApiException).getStatus()).toBe(409);
    expect(await ctx.prisma.user.count()).toBe(1);
    expect(await ctx.prisma.meal.count()).toBe(DEFAULT_MEALS.length);
    expect(await ctx.prisma.goal.count()).toBe(1);
  });

  it.each([
    ['e-mail sem formato válido', { email: 'foo' }, 'email'],
    ['e-mail com 300 caracteres', { email: `${'a'.repeat(290)}@vega.test` }, 'email'],
    ['nome vazio', { name: '  ' }, 'name'],
    ['senha com 7 caracteres', { password: '1234567' }, 'password'],
    ['senha com 257 caracteres', { password: 'a'.repeat(257) }, 'password'],
  ])('rejeita %s com VALIDATION e não cria nada', async (_label, override, field) => {
    const error = await account
      .createUserWithDefaults({
        email: 'ana@vega.test',
        name: 'Ana',
        password: PASSWORD,
        today: TODAY,
        ...override,
      })
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiException);
    const body = (error as ApiException).getResponse() as {
      error: { code: string; fields: Record<string, string> };
    };
    expect(body.error.code).toBe('VALIDATION');
    expect(Object.keys(body.error.fields)).toEqual([field]);
    expect(await ctx.prisma.user.count()).toBe(0);
    expect(await ctx.prisma.meal.count()).toBe(0);
  });

  it('apara e normaliza o e-mail para minúsculas', async () => {
    const me = await create(' Eu@X.COM ');

    expect(me.email).toBe('eu@x.com');
    expect((await ctx.prisma.user.findUniqueOrThrow({ where: { id: me.id } })).email).toBe(
      'eu@x.com',
    );
  });

  it('o usuário criado consegue fazer login', async () => {
    await create('ana@vega.test');

    const res = await ctx.http
      .post('/api/v1/auth/login')
      .set('x-forwarded-for', '203.0.113.50')
      .send({ email: 'ana@vega.test', password: PASSWORD });

    expect(res.status).toBe(200);
  });
});
