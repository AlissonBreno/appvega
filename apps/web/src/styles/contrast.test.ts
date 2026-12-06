import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { blend, contrast, readVars, resolveVar } from '../test/contrast';

// WCAG 2.2 AA: texto ≥ 4,5:1 (1.4.3); indicadores e bordas de controle ≥ 3:1 (1.4.11).
// Lido do disco: o Vitest esvazia imports de CSS (inclusive `?raw`).
const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'globals.css'), 'utf8');
const root = readVars(css, ':root');
const themes = {
  light: root,
  dark: { ...root, ...readVars(css, '.dark') },
};

/** Fundo translúcido do variant `destructive` (bg-destructive/N) em cada tema, base e hover. */
const dangerTint = { light: [0.1, 0.2], dark: [0.2, 0.3] } as const;

const PAGE_BACKGROUNDS = ['background', 'surface', 'surface-nested'] as const;

describe.each(Object.entries(themes) as [keyof typeof themes, Record<string, string>][])(
  'contraste dos tokens no tema %s',
  (themeName, vars) => {
    const c = (name: string) => resolveVar(vars, name);

    const textPairs: [string, string][] = [
      ...PAGE_BACKGROUNDS.flatMap((bg): [string, string][] => [
        ['text', bg],
        ['text-muted', bg],
        ['primary-text', bg],
        ['danger-text', bg],
      ]),
      ['foreground', 'muted'],
      ['muted-foreground', 'muted'],
      ['primary-foreground', 'primary'],
      ['secondary-foreground', 'secondary'],
      ['popover-foreground', 'popover'],
      ['card-foreground', 'card'],
    ];

    it.each(textPairs)('texto --%s sobre --%s ≥ 4,5:1', (fg, bg) => {
      expect(contrast(c(fg), c(bg))).toBeGreaterThanOrEqual(4.5);
    });

    it.each(PAGE_BACKGROUNDS.flatMap((bg) => dangerTint[themeName].map((a) => [bg, a] as const)))(
      'texto --danger-text sobre --destructive a %s (alfa %s) ≥ 4,5:1',
      (bg, alpha) => {
        const tinted = blend(c('destructive'), alpha, c(bg));
        expect(contrast(c('danger-text'), tinted)).toBeGreaterThanOrEqual(4.5);
      },
    );

    const indicatorPairs: [string, string][] = PAGE_BACKGROUNDS.flatMap(
      (bg): [string, string][] => [
        ['ring', bg],
        ['input', bg],
        ['danger-text', bg],
      ],
    );

    it.each(indicatorPairs)('indicador --%s sobre --%s ≥ 3:1', (fg, bg) => {
      expect(contrast(c(fg), c(bg))).toBeGreaterThanOrEqual(3);
    });
  },
);

describe('valores fixos da marca', () => {
  it('mantém as cores do spec', () => {
    const c = (name: string) => resolveVar(root, name).toLowerCase();
    expect([c('primary'), c('secondary'), c('tertiary'), c('danger')]).toEqual([
      '#10b37d',
      '#38bdf8',
      '#6366f1',
      '#ff5878',
    ]);
    expect([c('carb'), c('protein'), c('fat')]).toEqual(['#6366f1', '#10b37d', '#f2c614']);
    expect(resolveVar(themes.dark, 'background').toLowerCase()).toBe('#020617');
  });
});
