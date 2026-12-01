import { Injectable } from '@nestjs/common';
import {
  type FoodDetail,
  type FoodListItem,
  type FoodSearchQuery,
  normalizeText,
  round1,
  type UpsertFoodBody,
} from '@vega/domain';
import { ApiException } from '../common/api-exception.js';
import { FavoritesRepository } from './favorites.repository.js';
import { type FoodData, FoodsRepository, MIN_QUERY_LENGTH, toFoodDetail } from './foods.repository.js';

const notFound = () => new ApiException('NOT_FOUND', 'Alimento não encontrado');

const toFoodData = (body: UpsertFoodBody): FoodData => ({
  name: body.name,
  emoji: body.emoji,
  kcal: round1(body.kcal),
  carbG: round1(body.carbG),
  proteinG: round1(body.proteinG),
  fatG: round1(body.fatG),
  fiberG: body.fiberG === undefined ? null : round1(body.fiberG),
  nutrients: body.nutrients ?? {},
});

@Injectable()
export class FoodsService {
  constructor(
    private readonly foods: FoodsRepository,
    private readonly favorites: FavoritesRepository,
  ) {}

  /**
   * Com menos de 2 caracteres (após normalizar), não busca: devolve todos os favoritos
   * se `favorites=true` e `[]` caso contrário.
   */
  search(userId: string, query: FoodSearchQuery): Promise<FoodListItem[]> {
    const normalized = normalizeText(query.q ?? '');
    if (normalized.length < MIN_QUERY_LENGTH) {
      if (!query.favorites) return Promise.resolve([]);
      return this.foods.search(userId, { normalized: '', favoritesOnly: true, limit: query.limit });
    }
    return this.foods.search(userId, { normalized, favoritesOnly: query.favorites, limit: query.limit });
  }

  async get(userId: string, id: string): Promise<FoodDetail> {
    const food = await this.foods.findVisible(userId, id);
    if (!food) throw notFound();
    return toFoodDetail(food, userId, await this.favorites.isFavorite(userId, id));
  }

  async create(userId: string, body: UpsertFoodBody): Promise<FoodDetail> {
    return toFoodDetail(await this.foods.create(userId, toFoodData(body)), userId, false);
  }

  async update(userId: string, id: string, body: UpsertFoodBody): Promise<FoodDetail> {
    await this.ownedOrThrow(userId, id);
    const food = await this.foods.update(id, toFoodData(body));
    return toFoodDetail(food, userId, await this.favorites.isFavorite(userId, id));
  }

  async remove(userId: string, id: string): Promise<void> {
    await this.ownedOrThrow(userId, id);
    await this.foods.softDelete(id);
  }

  async addFavorite(userId: string, id: string): Promise<void> {
    if (!(await this.foods.findVisible(userId, id))) throw notFound();
    await this.favorites.add(userId, id);
  }

  removeFavorite(userId: string, id: string): Promise<void> {
    return this.favorites.remove(userId, id);
  }

  /** TACO: 403. De outro usuário ou excluído: 404. */
  private async ownedOrThrow(userId: string, id: string): Promise<void> {
    const food = await this.foods.findVisible(userId, id);
    if (!food) throw notFound();
    if (food.ownerId !== userId) {
      throw new ApiException('FORBIDDEN', 'Alimentos da TACO não podem ser alterados');
    }
  }
}
