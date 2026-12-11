/** Chaves de query de cada recurso, num lugar só (as invalidações usam os prefixos). */
export const queryKeys = {
  day: (date: string) => ['day', date] as const,
  dayMarks: (from: string, to: string) => ['day-marks', from, to] as const,
  me: () => ['me'] as const,
  goals: (date: string) => ['goals', date] as const,
  weights: (from: string, to: string) => ['weights', from, to] as const,
  meals: (archived: boolean) => ['meals', archived] as const,
  foods: (q: string, favorites: boolean) => ['foods', q, favorites] as const,
  food: (id: string) => ['food', id] as const,
  emoji: (name: string) => ['emoji', name] as const,
  nutrientLookupQuota: () => ['nutrient-lookup-quota'] as const,
};

/** Prefixos para invalidar todas as variações de um recurso. */
export const queryPrefixes = {
  day: ['day'],
  dayMarks: ['day-marks'],
  goals: ['goals'],
  weights: ['weights'],
  meals: ['meals'],
  foods: ['foods'],
} as const;
