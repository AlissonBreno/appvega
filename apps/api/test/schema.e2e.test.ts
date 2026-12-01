import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { newId } from '@vega/domain';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { resetDb, testDatabaseUrl } from './support/db.js';

const apiRoot = resolve(__dirname, '..');

describe('schema do banco', () => {
  const prisma = new PrismaClient();

  beforeAll(async () => {
    await prisma.$connect();
  });

  beforeEach(async () => {
    await resetDb(prisma);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  const createUser = () =>
    prisma.user.create({
      data: { id: newId(), email: `u-${newId()}@vega.test`, passwordHash: 'x', name: 'Usuária' },
    });

  const createMeal = (userId: string, name: string, archivedAt: Date | null = null) =>
    prisma.meal.create({
      data: { id: newId(), userId, name, emoji: '🍽️', position: 1, archivedAt },
    });

  it('cria os índices manuais da migração', async () => {
    const rows = await prisma.$queryRaw<{ indexname: string }[]>`
      SELECT indexname FROM pg_indexes
      WHERE schemaname = 'public'
        AND indexname IN ('meals_user_active_name_uq', 'foods_name_trgm_idx')
    `;

    expect(rows.map((r) => r.indexname).sort()).toEqual([
      'foods_name_trgm_idx',
      'meals_user_active_name_uq',
    ]);
  });

  it('recusa duas refeições ativas com o mesmo nome, sem diferenciar maiúsculas', async () => {
    const user = await createUser();
    await createMeal(user.id, 'Almoço');

    await expect(createMeal(user.id, 'almoço')).rejects.toMatchObject({ code: 'P2002' });
  });

  it('aceita o mesmo nome quando a refeição anterior está arquivada', async () => {
    const user = await createUser();
    await createMeal(user.id, 'Almoço', new Date());

    await expect(createMeal(user.id, 'almoço')).resolves.toMatchObject({ name: 'almoço' });
  });

  it('não tem drift entre o banco migrado e o schema.prisma', () => {
    const result = spawnSync(
      resolve(apiRoot, 'node_modules/.bin/prisma'),
      [
        'migrate',
        'diff',
        '--from-url',
        testDatabaseUrl(),
        '--to-schema-datamodel',
        'prisma/schema.prisma',
        '--exit-code',
      ],
      { cwd: apiRoot, encoding: 'utf8' },
    );

    expect({ status: result.status, stdout: result.stdout }).toEqual({
      status: 0,
      stdout: expect.stringContaining('No difference detected'),
    });
  });
});
