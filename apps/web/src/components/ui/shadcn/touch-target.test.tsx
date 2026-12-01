import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Button } from './button';
import { Input } from './input';

// WCAG 2.5.5/spec §9: áreas de toque de pelo menos 44 px (h-11 / min-h-11 = 2.75rem).
describe('áreas de toque', () => {
  it.each(['default', 'lg', 'icon', 'icon-lg'] as const)(
    'Button size=%s tem min-h-11 e min-w-11',
    (size) => {
      render(<Button size={size}>ok</Button>);
      const button = screen.getByRole('button');
      expect(button.className).toMatch(/(^|\s)min-h-11(\s|$)/);
      expect(button.className).toMatch(/(^|\s)min-w-11(\s|$)/);
    },
  );

  it('Input tem h-11', () => {
    render(<Input aria-label="campo" />);
    expect(screen.getByRole('textbox').className).toMatch(/(^|\s)h-11(\s|$)/);
  });
});
