import { describe, expect, it, vi } from 'vitest';
import { GeminiLookupError, lookupNutrients } from './gemini-nutrient-lookup.js';

const okBody = {
  emoji: '🍞',
  kcal: 300,
  carbG: 50,
  proteinG: 8,
  fatG: 3,
  fiberG: null,
  nutrients: {
    calcium: null,
    iron: null,
    sodium: 10,
    potassium: null,
    magnesium: null,
    cholesterol: null,
  },
};

const geminiResponse = (text: string, status = 200) =>
  vi.fn<typeof fetch>(async () => new Response(JSON.stringify({
    candidates: [{ content: { parts: [{ text }] } }],
  }), { status }));

describe('lookupNutrients', () => {
  it('manda o nome em JSON separado e devolve o schema aceito', async () => {
    const fetchImpl = geminiResponse(JSON.stringify(okBody));
    const value = await lookupNutrients('Pão francês', fetchImpl, 'test-key');
    expect(value.kcal).toBe(300);
    const init = fetchImpl.mock.calls[0]?.[1] as RequestInit;
    const body = JSON.parse(String(init.body)) as {
      systemInstruction: { parts: { text: string }[] };
      contents: { parts: { text: string }[] }[];
      tools: unknown[];
    };
    expect(body.contents[0]?.parts[0]?.text).toBe('{"name":"Pão francês"}');
    expect(body.systemInstruction.parts[0]?.text).toContain('kcal');
    expect(body.tools).toEqual([{ google_search: {} }]);
    expect(String(init.headers && (init.headers as Record<string, string>)['x-goog-api-key'])).toBe(
      'test-key',
    );
  });

  it('texto sem JSON é empty; HTTP 500 é provider', async () => {
    const empty = await lookupNutrients('Pão', geminiResponse('sem json aqui'), 'k').catch(
      (error: unknown) => error,
    );
    expect(empty).toBeInstanceOf(GeminiLookupError);
    expect(empty).toMatchObject({ kind: 'empty' });

    const provider = await lookupNutrients(
      'Pão',
      vi.fn(async () => new Response('nope', { status: 500 })),
      'k',
    ).catch((error: unknown) => error);
    expect(provider).toBeInstanceOf(GeminiLookupError);
    expect(provider).toMatchObject({ kind: 'provider' });
  });
});
