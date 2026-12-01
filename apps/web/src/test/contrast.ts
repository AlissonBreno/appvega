/** Contraste WCAG 2.x entre cores hex (#rrggbb), com mistura alfa para fundos translúcidos. */
type Rgb = [number, number, number];

export function parseHex(hex: string): Rgb {
  const match = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!match?.[1]) throw new Error(`Cor inválida: ${hex}`);
  const n = Number.parseInt(match[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** `top` com opacidade `alpha` sobre `bottom` (como `bg-x/10` do Tailwind). */
export function blend(top: string, alpha: number, bottom: string): string {
  const a = parseHex(top);
  const b = parseHex(bottom);
  const mixed = a.map((c, i) => Math.round(c * alpha + (b[i] ?? 0) * (1 - alpha)));
  return `#${mixed.map((c) => c.toString(16).padStart(2, '0')).join('')}`;
}

function luminance(hex: string): number {
  const [r, g, b] = parseHex(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** Lê as variáveis de um bloco CSS (`:root {` ou `.dark {`) do texto da folha de estilo. */
export function readVars(css: string, selector: string): Record<string, string> {
  const start = css.indexOf(`\n${selector} {`);
  if (start < 0) throw new Error(`Bloco ${selector} não encontrado`);
  const body = css.slice(start, css.indexOf('}', start));
  const vars: Record<string, string> = {};
  for (const [, name, value] of body.matchAll(/--([\w-]+):\s*([^;]+);/g)) {
    if (name && value) vars[name] = value.trim();
  }
  return vars;
}

/** Resolve `var(--x)` em cadeia até chegar num hex. */
export function resolveVar(vars: Record<string, string>, name: string): string {
  let value = vars[name];
  for (let depth = 0; value?.startsWith('var(') && depth < 10; depth++) {
    value = vars[value.slice(6, -1)];
  }
  if (!value) throw new Error(`Token --${name} não definido`);
  return value;
}
