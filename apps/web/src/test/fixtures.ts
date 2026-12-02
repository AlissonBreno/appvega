import type { Day, FoodDetail, FoodListItem, Me } from '@vega/domain';

export const DATE = '2026-11-30';
export const MEAL_ID = '0193f0a0-0000-7000-8000-000000000001';
export const FOOD_ID = '0193f0a0-0000-7000-8000-000000000101';
export const ENTRY_A = '0193f0a0-0000-7000-8000-000000000201';
export const ENTRY_B = '0193f0a0-0000-7000-8000-000000000202';
export const USER_ID = '0193f0a0-0000-7000-8000-000000000301';

const per100 = { kcal: 128, carbG: 28.1, proteinG: 2.5, fatG: 0.2 };

export const day: Day = {
  date: DATE,
  goals: {
    effectiveFrom: '2026-11-01',
    kcal: 2000,
    carbG: 250,
    proteinG: 120,
    fatG: 60,
    source: 'manual',
  },
  totals: { kcal: 448, carbG: 98.4, proteinG: 8.8, fatG: 0.7 },
  meals: [
    {
      id: MEAL_ID,
      name: 'Almoço',
      emoji: '🍽️',
      position: 1,
      archived: false,
      entries: [
        {
          id: ENTRY_A,
          mealId: MEAL_ID,
          foodId: FOOD_ID,
          foodName: 'Arroz branco cozido',
          foodEmoji: '🍚',
          grams: 150,
          per100,
          kcal: 192,
          carbG: 42.2,
          proteinG: 3.8,
          fatG: 0.3,
        },
        {
          id: ENTRY_B,
          mealId: MEAL_ID,
          foodId: FOOD_ID,
          foodName: 'Arroz branco cozido',
          foodEmoji: '🍚',
          grams: 200,
          per100,
          kcal: 256,
          carbG: 56.2,
          proteinG: 5,
          fatG: 0.4,
        },
      ],
    },
  ],
};

export const arroz: FoodListItem = {
  id: FOOD_ID,
  name: 'Arroz branco cozido',
  emoji: '🍚',
  kcal: 128,
  isFavorite: false,
  isOwn: false,
};

/** Detalhe do arroz (TACO): valores por 100 g. */
export const arrozDetail: FoodDetail = {
  ...arroz,
  carbG: 28.1,
  proteinG: 2.5,
  fatG: 0.2,
  fiberG: 1.6,
  nutrients: { calcium: 4, iron: 0.1, sodium: 1 },
  source: 'taco',
  category: 'Cereais e derivados',
};

export const me: Me = {
  id: USER_ID,
  email: 'ana@exemplo.com',
  name: 'Ana',
  sex: null,
  birthDate: null,
  heightCm: null,
  activityLevel: null,
  theme: 'system',
  createdAt: '2026-11-24T15:00:00.000Z',
  latestWeight: null,
};
