export type DayProgress = 'none' | 'in_progress' | 'on_track';

export interface DayProgressInput {
  kcal: number;
  goalKcal: number;
  hasEntries: boolean;
}

/**
 * Situação de progresso diário com base apenas em kcal:
 * - `none`: nenhum alimento registrado.
 * - `on_track`: meta maior que zero e consumo de pelo menos 90% dela, sem teto.
 * - `in_progress`: pelo menos um alimento e ainda abaixo de 90% (ou meta zero).
 *
 * A comparação usa `kcal * 10 >= goalKcal * 9` para o limite de 90% não depender de ponto flutuante.
 */
export const dayProgress = ({ kcal, goalKcal, hasEntries }: DayProgressInput): DayProgress => {
  if (!hasEntries) return 'none';
  if (goalKcal > 0 && kcal * 10 >= goalKcal * 9) return 'on_track';
  return 'in_progress';
};
