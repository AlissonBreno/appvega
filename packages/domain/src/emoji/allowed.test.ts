import { describe, expect, it } from 'vitest';
import { isEmojiAllowed } from './allowed.js';

describe('isEmojiAllowed', () => {
  it('rejeita emoji acima do Emoji 13.0', () => {
    expect(isEmojiAllowed('🫛')).toBe(false);
  });
  it('aceita emoji até 13.0 e a exceção', () => {
    expect(isEmojiAllowed('🍚')).toBe(true);
    expect(isEmojiAllowed('🫘')).toBe(true);
  });
  it('ignora o seletor de variação', () => {
    expect(isEmojiAllowed('🍽️')).toBe(true);
    expect(isEmojiAllowed('🍽')).toBe(true);
  });
  it('rejeita texto que não é emoji', () => {
    expect(isEmojiAllowed('abc')).toBe(false);
  });
});
