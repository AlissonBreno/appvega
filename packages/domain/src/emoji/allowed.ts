import emojiData from 'unicode-emoji-json/data-by-emoji.json' with { type: 'json' };

/** Emojis acima do Emoji 13.0 que aceitamos mesmo assim. */
export const EMOJI_EXCEPTIONS: readonly string[] = ['🫘'];

const MAX_EMOJI_VERSION = 13.0;
const VARIATION_SELECTOR = /️/g;

const data: Record<string, { emoji_version: string }> = emojiData;

const strip = (e: string): string => e.replace(VARIATION_SELECTOR, '');

const versionByEmoji = new Map<string, number>(
  Object.entries(data).map(([emoji, info]) => [strip(emoji), Number(info.emoji_version)]),
);

export function isEmojiAllowed(e: string): boolean {
  const key = strip(e);
  if (EMOJI_EXCEPTIONS.some((x) => strip(x) === key)) return true;
  const version = versionByEmoji.get(key);
  return version !== undefined && version <= MAX_EMOJI_VERSION;
}
