import { acceptNutrientLookup, type NutrientLookupResponse } from '@vega/domain';
import { NUTRIENT_LOOKUP_MODEL, NUTRIENT_LOOKUP_SYSTEM } from './nutrient-lookup-prompt.js';

export class GeminiLookupError extends Error {
  constructor(readonly kind: 'provider' | 'empty' | 'invalid') {
    super(kind);
  }
}

const endpoint = () =>
  `https://generativelanguage.googleapis.com/v1beta/models/${NUTRIENT_LOOKUP_MODEL}:generateContent`;

export const lookupNutrients = async (
  name: string,
  fetchImpl: typeof fetch,
  apiKey: string,
): Promise<NutrientLookupResponse> => {
  let response: Response;
  try {
    response = await fetchImpl(endpoint(), {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: NUTRIENT_LOOKUP_SYSTEM }] },
        contents: [{ role: 'user', parts: [{ text: JSON.stringify({ name }) }] }],
        tools: [{ google_search: {} }],
      }),
    });
  } catch {
    throw new GeminiLookupError('provider');
  }
  if (!response.ok) throw new GeminiLookupError('provider');
  const payload = (await response.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  const text = payload.candidates?.[0]?.content?.parts?.map((part) => part.text ?? '').join('') ?? '';
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) throw new GeminiLookupError('empty');
  let raw: unknown;
  try {
    raw = JSON.parse(text.slice(start, end + 1));
  } catch {
    throw new GeminiLookupError('empty');
  }
  const accepted = acceptNutrientLookup(raw, name);
  if (!accepted.ok) throw new GeminiLookupError(accepted.reason);
  return accepted.value;
};
