import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { me } from '~/test/fixtures';
import { nameInitials, ProfileSummary } from './profile-summary';

describe('iniciais do avatar', () => {
  it('usa a primeira letra do primeiro nome e do último', () => {
    expect(nameInitials('Alisson Goulart')).toBe('AG');
    expect(nameInitials('  alisson   goulart  ')).toBe('AG');
    expect(nameInitials('Álvaro dos Santos')).toBe('ÁS');
    expect(nameInitials('Ana')).toBe('A');
    expect(nameInitials('   ')).toBe('');
  });

  it('mostra as iniciais no lugar do ícone', () => {
    render(<ProfileSummary me={{ ...me, name: 'Alisson Goulart' }} kcalGoal={2000} />);
    expect(screen.getByText('AG', { selector: '[aria-hidden="true"]' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Alisson Goulart' })).toBeTruthy();
  });
});
