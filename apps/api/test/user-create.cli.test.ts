import { execFileSync, spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { DEFAULT_MEALS } from '@vega/domain';
import { resetDb, testDatabaseUrl } from './support/db.js';

const apiRoot = resolve(__dirname, '..');
const repoRoot = resolve(apiRoot, '../..');

describe('user:create (CLI)', () => {
  const prisma = new PrismaClient({ datasourceUrl: testDatabaseUrl() });

  const run = (args: string[], input: string) =>
    spawnSync('node', ['dist/cli.js', 'user:create', ...args], {
      cwd: apiRoot,
      input,
      encoding: 'utf8',
      env: { ...process.env, DATABASE_URL: testDatabaseUrl() },
    });

  beforeAll(() => {
    execFileSync('pnpm', ['--filter', '@vega/api...', 'build'], { cwd: repoRoot, stdio: 'inherit' });
  }, 300_000);

  beforeEach(async () => {
    await resetDb(prisma);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('cria o usuário com a senha vinda da entrada padrão', async () => {
    const result = run(
      ['--email', 'cli@x.com', '--name', 'Cli', '--password-stdin'],
      'senha-forte-123\n',
    );

    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout + result.stderr).not.toContain('senha-forte-123');
    const user = await prisma.user.findUnique({ where: { email: 'cli@x.com' } });
    expect(user?.name).toBe('Cli');
    expect(await prisma.meal.count({ where: { userId: user?.id } })).toBe(DEFAULT_MEALS.length);
    expect(await prisma.goal.count({ where: { userId: user?.id } })).toBe(1);
  });

  it('rejeita senha com menos de 8 caracteres', async () => {
    const result = run(['--email', 'cli@x.com', '--name', 'Cli', '--password-stdin'], 'curta\n');

    expect(result.status).not.toBe(0);
    expect(await prisma.user.count()).toBe(0);
  });

  it('e-mail repetido sai com código diferente de zero e mensagem em pt-BR', async () => {
    const args = ['--email', 'cli@x.com', '--name', 'Cli', '--password-stdin'];
    expect(run(args, 'senha-forte-123\n').status).toBe(0);

    const result = run(['--email', 'CLI@x.com', '--name', 'Outro', '--password-stdin'], 'senha-forte-123\n');

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('Já existe');
    expect(await prisma.user.count()).toBe(1);
  });

  it('e-mail inválido sai com código 1 e mensagem em pt-BR', async () => {
    const result = run(
      ['--email', 'foo', '--name', 'Cli', '--password-stdin'],
      'senha-forte-123\n',
    );

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('E-mail inválido');
    expect(await prisma.user.count()).toBe(0);
  });
});
