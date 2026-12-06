import { screen } from '@testing-library/react';
import type {
  ChangePasswordBody,
  Goals,
  Me,
  PatchMeBody,
  PostGoalsBody,
  PutWeightBody,
} from '@vega/domain';
import { http, HttpResponse } from 'msw';
import { me as defaultMe } from './fixtures';
import { server } from './server';

export const goals: Goals = {
  effectiveFrom: '2026-11-01',
  kcal: 2000,
  carbG: 250,
  proteinG: 100,
  fatG: 67,
  source: 'manual',
};

export type ProfileCalls = {
  goals: PostGoalsBody[];
  weights: { date: string; body: PutWeightBody }[];
  patches: PatchMeBody[];
  passwords: ChangePasswordBody[];
};

type ServeOptions = {
  me?: Me;
  /** Resposta do `POST /auth/password`; por padrão, 204. */
  password?: () => Response;
  /** Resposta do `PATCH /me`; por padrão, o usuário com o corpo aplicado. */
  patch?: (body: PatchMeBody) => Response;
};

/** Handlers do Perfil (metas, peso, `PATCH /me` e troca de senha), com as chamadas registradas. */
export function serveProfile(options: ServeOptions = {}): ProfileCalls {
  const user = options.me ?? defaultMe;
  const calls: ProfileCalls = { goals: [], weights: [], patches: [], passwords: [] };
  server.use(
    // Depois de um POST, o GET devolve a versão nova (como a API).
    http.get('*/api/v1/me/goals', () => {
      const saved = calls.goals.at(-1);
      return HttpResponse.json(saved ? ({ ...saved, source: 'manual' } satisfies Goals) : goals);
    }),
    http.post('*/api/v1/me/goals', async ({ request }) => {
      const body = (await request.json()) as PostGoalsBody;
      calls.goals.push(body);
      return HttpResponse.json({ ...body, source: 'manual' } satisfies Goals);
    }),
    http.put('*/api/v1/me/weights/:date', async ({ request, params }) => {
      const body = (await request.json()) as PutWeightBody;
      calls.weights.push({ date: String(params.date), body });
      return HttpResponse.json({ date: String(params.date), weightKg: body.weightKg });
    }),
    http.patch('*/api/v1/me', async ({ request }) => {
      const body = (await request.json()) as PatchMeBody;
      calls.patches.push(body);
      if (options.patch) return options.patch(body);
      return HttpResponse.json({ ...user, ...body } satisfies Me);
    }),
    http.post('*/api/v1/auth/password', async ({ request }) => {
      calls.passwords.push((await request.json()) as ChangePasswordBody);
      return options.password ? options.password() : new HttpResponse(null, { status: 204 });
    }),
  );
  return calls;
}

/** Seção do Perfil pelo título (h2). */
export const section = (name: string) => screen.findByRole('region', { name });
