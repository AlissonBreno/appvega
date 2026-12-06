import { describe, expect, it } from 'vitest';
import type { Macros } from '../portion.js';
import {
  ChangePasswordBodySchema,
  CreateBatchBodySchema,
  CreateMealBodySchema,
  DayMarkSchema,
  DayMarksQuerySchema,
  FoodSearchQuerySchema,
  GoalsQuerySchema,
  LoginBodySchema,
  UpsertFoodBodySchema,
  PostGoalsBodySchema,
  type MacrosSchema,
} from './index.js';
import type { z } from 'zod';

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
  ? true
  : false;
const macrosMatch: Equal<z.infer<typeof MacrosSchema>, Macros> = true;

const id = '3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b';

describe('contratos da API', () => {
  it('MacrosSchema espelha o tipo Macros', () => {
    expect(macrosMatch).toBe(true);
  });

  it('CreateBatchBody valida itens e gramas', () => {
    const base = { id, mealId: id };
    expect(CreateBatchBodySchema.safeParse({ ...base, items: [] }).success).toBe(false);
    expect(
      CreateBatchBodySchema.safeParse({ ...base, items: [{ foodId: id, grams: 0 }] }).success,
    ).toBe(false);
    expect(
      CreateBatchBodySchema.safeParse({ ...base, items: [{ foodId: id, grams: 5001 }] }).success,
    ).toBe(false);
    expect(
      CreateBatchBodySchema.safeParse({ ...base, items: [{ foodId: id, grams: 1 }] }).success,
    ).toBe(true);
  });

  it('CreateBatchBody aceita até 50 itens', () => {
    const base = { id, mealId: id };
    const items = (n: number) => Array.from({ length: n }, () => ({ foodId: id, grams: 100 }));
    expect(CreateBatchBodySchema.safeParse({ ...base, items: items(50) }).success).toBe(true);
    expect(CreateBatchBodySchema.safeParse({ ...base, items: items(51) }).success).toBe(false);
  });

  it('UpsertFoodBody limita os valores por 100 g (kcal até 900, gramas até 100)', () => {
    const food = { name: 'Bolo', emoji: '🍰', kcal: 900, carbG: 100, proteinG: 100, fatG: 100 };
    expect(UpsertFoodBodySchema.safeParse({ ...food, fiberG: 100 }).success).toBe(true);
    for (const over of [
      { kcal: 901 },
      { carbG: 101 },
      { proteinG: 101 },
      { fatG: 101 },
      { fiberG: 101 },
    ]) {
      expect(UpsertFoodBodySchema.safeParse({ ...food, ...over }).success, JSON.stringify(over)).toBe(
        false,
      );
    }
  });

  it('ChangePasswordBody rejeita senha nova de 7 caracteres', () => {
    expect(
      ChangePasswordBodySchema.safeParse({ currentPassword: 'x', newPassword: '1234567' }).success,
    ).toBe(false);
    expect(
      ChangePasswordBodySchema.safeParse({ currentPassword: 'x', newPassword: '12345678' }).success,
    ).toBe(true);
  });

  it('ChangePasswordBody limita as senhas a 256 caracteres', () => {
    const ok = 'a'.repeat(256);
    const long = 'a'.repeat(257);
    expect(
      ChangePasswordBodySchema.safeParse({ currentPassword: ok, newPassword: ok }).success,
    ).toBe(true);
    expect(
      ChangePasswordBodySchema.safeParse({ currentPassword: 'x', newPassword: long }).success,
    ).toBe(false);
    expect(
      ChangePasswordBodySchema.safeParse({ currentPassword: long, newPassword: ok }).success,
    ).toBe(false);
  });

  it('LoginBody apara e normaliza o e-mail antes de validar', () => {
    expect(LoginBodySchema.parse({ email: ' A@B.com ', password: 'x' }).email).toBe('a@b.com');
    expect(LoginBodySchema.safeParse({ email: 'nao-e-email', password: 'x' }).success).toBe(false);
    expect(LoginBodySchema.safeParse({ email: 'a@b.com', password: '' }).success).toBe(false);
  });

  it('CreateMealBody apara o nome e rejeita vazio', () => {
    expect(CreateMealBodySchema.parse({ name: '  Ceia  ', emoji: '🌙' }).name).toBe('Ceia');
    expect(CreateMealBodySchema.safeParse({ name: '', emoji: '🌙' }).success).toBe(false);
  });

  it('FoodSearchQuery lê a query string', () => {
    expect(FoodSearchQuerySchema.parse({ favorites: 'false' }).favorites).toBe(false);
    expect(FoodSearchQuerySchema.parse({ favorites: 'true' }).favorites).toBe(true);
    expect(FoodSearchQuerySchema.parse({}).limit).toBe(30);
    expect(FoodSearchQuerySchema.parse({ limit: '10' }).limit).toBe(10);
    expect(FoodSearchQuerySchema.safeParse({ limit: '51' }).success).toBe(false);
  });

  it('GoalsQuery exige date', () => {
    expect(GoalsQuerySchema.safeParse({}).success).toBe(false);
    expect(GoalsQuerySchema.safeParse({ date: '2026-11-30' }).success).toBe(true);
  });

  it('PostGoalsBody exige effectiveFrom', () => {
    const b = { kcal: 2000, carbG: 250, proteinG: 120, fatG: 60 };
    expect(PostGoalsBodySchema.safeParse(b).success).toBe(false);
    expect(PostGoalsBodySchema.safeParse({ ...b, effectiveFrom: '2026-11-30' }).success).toBe(true);
  });

  it('DayMarksQuery e DayMark validam datas e valores', () => {
    expect(DayMarksQuerySchema.safeParse({ from: '2026-11-01', to: '2026-11-30' }).success).toBe(
      true,
    );
    expect(DayMarksQuerySchema.safeParse({ from: '2026-11-01' }).success).toBe(false);
    expect(DayMarksQuerySchema.safeParse({ from: '2026-02-30', to: '2026-03-01' }).success).toBe(
      false,
    );
    expect(
      DayMarkSchema.safeParse({ date: '2026-11-30', kcal: 1520.5, goalKcal: 2000 }).success,
    ).toBe(true);
    expect(
      DayMarkSchema.safeParse({ date: '2026-11-30', kcal: -1, goalKcal: 2000 }).success,
    ).toBe(false);
  });
});
