import { describe, expect, it } from 'vitest';
import { shouldReload } from './preload-reload';

describe('shouldReload', () => {
  it('recarrega quando nunca recarregou ou passou a janela', () => {
    expect(shouldReload(100_000, null)).toBe(true);
    expect(shouldReload(100_000, 80_000)).toBe(true);
  });
  it('não recarrega de novo dentro de 10 s nem com valor inválido de relógio', () => {
    expect(shouldReload(100_000, 95_000)).toBe(false);
    expect(shouldReload(100_000, Number.NaN)).toBe(true);
  });
});
