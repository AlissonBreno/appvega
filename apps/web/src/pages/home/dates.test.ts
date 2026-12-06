import { describe, expect, it } from 'vitest';
import { monthMarksRange } from '~/api/diary';
import { monthGridDays, monthYearLabel, shiftMonth } from './dates';

describe('monthYearLabel', () => {
  it('formata mês e ano em pt-BR capitalizado', () => {
    expect(monthYearLabel('2026-11')).toBe('Novembro de 2026');
    expect(monthYearLabel('2026-01')).toBe('Janeiro de 2026');
    expect(monthYearLabel('2024-02')).toBe('Fevereiro de 2024');
  });
});

describe('shiftMonth', () => {
  it('avança e volta meses, virando o ano', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(shiftMonth('2026-03', -1)).toBe('2026-02');
    expect(shiftMonth('2026-03', 1)).toBe('2026-04');
    expect(shiftMonth('2026-03', 0)).toBe('2026-03');
  });
});

describe('monthGridDays', () => {
  it('fevereiro/2026 tem 28 células, todas do mês', () => {
    const cells = monthGridDays('2026-02');
    expect(cells).toHaveLength(28);
    expect(cells.every((cell) => cell.inMonth)).toBe(true);
    expect(cells[0]!.day).toBe('2026-02-01');
    expect(cells[0]!.dayNumber).toBe(1);
    expect(cells[0]!.longLabel).toBe('Domingo, 1 de fevereiro');
    expect(cells[27]!.day).toBe('2026-02-28');
  });

  it('novembro/2026 tem 35 células', () => {
    const cells = monthGridDays('2026-11');
    expect(cells).toHaveLength(35);
    expect(cells.slice(0, 30).every((c) => c.inMonth)).toBe(true);
    expect(cells[0]!.day).toBe('2026-11-01');
    expect(cells.slice(30).map((c) => c.day)).toEqual([
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
    ]);
    expect(cells.slice(30).every((c) => !c.inMonth)).toBe(true);
  });

  it('agosto/2026 tem 42 células com dias de fora', () => {
    const cells = monthGridDays('2026-08');
    expect(cells).toHaveLength(42);
    expect(cells.slice(0, 6).map((c) => c.day)).toEqual([
      '2026-07-26',
      '2026-07-27',
      '2026-07-28',
      '2026-07-29',
      '2026-07-30',
      '2026-07-31',
    ]);
    expect(cells.slice(0, 6).every((c) => !c.inMonth)).toBe(true);
    expect(cells.slice(6, 37).every((c) => c.inMonth)).toBe(true);
    expect(cells[6]!.day).toBe('2026-08-01');
    expect(cells[36]!.day).toBe('2026-08-31');
    expect(cells.slice(37).map((c) => c.day)).toEqual([
      '2026-09-01',
      '2026-09-02',
      '2026-09-03',
      '2026-09-04',
      '2026-09-05',
    ]);
    expect(cells.slice(37).every((c) => !c.inMonth)).toBe(true);
  });

  it('fevereiro/2024 bissexto inclui dia 29', () => {
    const cell = monthGridDays('2024-02').find((c) => c.day === '2024-02-29');
    expect(cell?.inMonth).toBe(true);
    expect(cell?.dayNumber).toBe(29);
  });

  it.each([2024, 2026])('invariantes de grade em %i', (year) => {
    for (let month = 1; month <= 12; month += 1) {
      const ym = `${year}-${String(month).padStart(2, '0')}`;
      const cells = monthGridDays(ym);
      const range = monthMarksRange(`${ym}-01`);
      expect(cells.length % 7).toBe(0);
      expect(cells[0]!.day >= range.from).toBe(true);
      expect(cells.at(-1)!.day <= range.to).toBe(true);
    }
  });
});
