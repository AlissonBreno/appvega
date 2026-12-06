import { describe, expect, it, vi } from 'vitest';

describe('zod sem JIT (CSP script-src sem unsafe-eval)', () => {
  it('com o módulo carregado antes, criar e usar um z.object nunca chama new Function', async () => {
    // A sonda `new Function("")` do zod roda ao criar o primeiro z.object; com a CSP do nginx ela
    // é bloqueada e o navegador dispara um `securitypolicyviolation` (o zod engole o erro).
    const probe = vi.spyOn(globalThis, 'Function');
    await import('./zod-jitless');
    const { z } = await import('zod');
    const schema = z.object({ name: z.string() });
    expect(schema.parse({ name: 'Arroz' })).toEqual({ name: 'Arroz' });
    expect(probe).not.toHaveBeenCalled();
  });
});
