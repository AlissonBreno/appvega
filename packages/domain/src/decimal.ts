/** Arredonda para 1 casa decimal, robusto a erros de ponto flutuante. */
export const round1 = (n: number): number => Math.round(Number((n * 10).toPrecision(12))) / 10;

/** Aceita "150,5", "150.5" e "1.234,5". Devolve null se inválido. */
export const parseDecimalBR = (input: string): number | null => {
  const s = input.trim();
  if (s === '') return null;
  let normalized: string;
  if (s.includes(',')) {
    if (s.split(',').length > 2) return null;
    normalized = s.replace(/\./g, '').replace(',', '.');
  } else {
    normalized = s;
  }
  if (!/^\d+(\.\d+)?$/.test(normalized)) return null;
  const n = Number(normalized);
  return Number.isFinite(n) ? n : null;
};
