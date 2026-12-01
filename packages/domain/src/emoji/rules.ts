export interface EmojiRule {
  /** Palavra-chave já normalizada (minúsculas, sem acento). */
  keyword: string;
  emoji: string;
}

export const EMOJI_RULES: readonly EmojiRule[] = [
  { keyword: 'arroz', emoji: '🍚' },
  { keyword: 'feijao', emoji: '🫘' },
  { keyword: 'frango', emoji: '🍗' },
  { keyword: 'ovo', emoji: '🥚' },
  { keyword: 'banana', emoji: '🍌' },
  { keyword: 'maca', emoji: '🍎' },
  { keyword: 'pao de queijo', emoji: '🧀' },
  { keyword: 'pao', emoji: '🍞' },
  { keyword: 'paes', emoji: '🍞' },
  { keyword: 'paes de queijo', emoji: '🧀' },
  { keyword: 'queijo', emoji: '🧀' },
  { keyword: 'leite', emoji: '🥛' },
  { keyword: 'cafe', emoji: '☕' },
  { keyword: 'batata', emoji: '🥔' },
  { keyword: 'peixe', emoji: '🐟' },
  { keyword: 'salmao', emoji: '🐟' },
  { keyword: 'macarrao', emoji: '🍝' },
  { keyword: 'tomate', emoji: '🍅' },
  { keyword: 'cenoura', emoji: '🥕' },
  { keyword: 'laranja', emoji: '🍊' },
  { keyword: 'carne', emoji: '🥩' },
  { keyword: 'chocolate', emoji: '🍫' },
  { keyword: 'cerveja', emoji: '🍺' },
  { keyword: 'pizza', emoji: '🍕' },
  { keyword: 'leite de coco', emoji: '🥥' },
  // 'bolo' antes de 'coco': com o mesmo tamanho, a ordem do arquivo decide ('Bolo, pronto, coco' é bolo).
  { keyword: 'bolo', emoji: '🍰' },
  { keyword: 'coco', emoji: '🥥' },
  { keyword: 'camarao', emoji: '🦐' },
  { keyword: 'doce de leite', emoji: '🍮' },
  { keyword: 'canjica', emoji: '🌽' },
];
