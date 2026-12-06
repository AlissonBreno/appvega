import { Body, Controller, Get, Param, Patch, Post, Put, Query } from '@nestjs/common';
import {
  type Goals,
  GoalsQuerySchema,
  type Me,
  MeSchema,
  type PatchMeBody,
  PatchMeBodySchema,
  type PostGoalsBody,
  PostGoalsBodySchema,
  type PutWeightBody,
  PutWeightBodySchema,
  type Weight,
  WeightSchema,
  addDays,
  isoDaySchema,
} from '@vega/domain';
import { z } from 'zod';
import { ApiException } from '../common/api-exception.js';
import { CurrentUser } from '../common/current-user.decorator.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { GoalsRepository } from './goals.repository.js';
import { UsersRepository } from './users.repository.js';
import { WeightsRepository } from './weights.repository.js';

const WeightsQuerySchema = z.object({ from: isoDaySchema.optional(), to: isoDaySchema.optional() });
const DateParamSchema = isoDaySchema;

@Controller('me')
export class MeController {
  constructor(
    private readonly users: UsersRepository,
    private readonly weights: WeightsRepository,
    private readonly goals: GoalsRepository,
  ) {}

  @Get()
  me(@CurrentUser() userId: string): Promise<Me> {
    return this.buildMe(userId);
  }

  /** `{}` é um no-op: nada é gravado e o perfil atual é devolvido. */
  @Patch()
  async patch(
    @CurrentUser() userId: string,
    @Body(new ZodValidationPipe(PatchMeBodySchema)) body: PatchMeBody,
  ): Promise<Me> {
    if (Object.keys(body).length > 0) await this.users.update(userId, body);
    return this.buildMe(userId);
  }

  @Get('weights')
  listWeights(
    @CurrentUser() userId: string,
    @Query(new ZodValidationPipe(WeightsQuerySchema)) query: z.infer<typeof WeightsQuerySchema>,
  ): Promise<Weight[]> {
    return this.weights.list(userId, query.from, query.to);
  }

  @Put('weights/:date')
  async putWeight(
    @CurrentUser() userId: string,
    @Param('date', new ZodValidationPipe(DateParamSchema)) date: string,
    @Body(new ZodValidationPipe(PutWeightBodySchema)) body: PutWeightBody,
  ): Promise<Weight> {
    // O formulário recusa dia futuro. Aqui cabe até amanhã (UTC) para cobrir o fuso.
    const today = new Date().toISOString().slice(0, 10);
    if (date > addDays(today, 1)) {
      throw new ApiException('UNPROCESSABLE', 'A data não pode ser no futuro', {
        date: 'A data não pode ser no futuro',
      });
    }
    return WeightSchema.parse(await this.weights.upsert(userId, date, body.weightKg));
  }

  @Get('goals')
  currentGoals(
    @CurrentUser() userId: string,
    @Query(new ZodValidationPipe(GoalsQuerySchema)) query: { date: string },
  ): Promise<Goals> {
    return this.goals.currentAt(userId, query.date);
  }

  /**
   * Só aceita `effectiveFrom` entre a data UTC do servidor menos 1 dia e mais 1 dia: cobre
   * qualquer fuso e impede reescrever o passado.
   */
  @Post('goals')
  async postGoals(
    @CurrentUser() userId: string,
    @Body(new ZodValidationPipe(PostGoalsBodySchema)) body: PostGoalsBody,
  ): Promise<Goals> {
    const today = new Date().toISOString().slice(0, 10);
    if (body.effectiveFrom < addDays(today, -1) || body.effectiveFrom > addDays(today, 1)) {
      throw new ApiException(
        'UNPROCESSABLE',
        'A meta só pode começar entre ontem e amanhã',
        { effectiveFrom: 'Data fora da janela permitida' },
      );
    }
    const { effectiveFrom, kcal, ...macros } = body;
    return this.goals.upsert(userId, effectiveFrom, { kcal, ...macros });
  }

  private async buildMe(userId: string): Promise<Me> {
    const user = await this.users.findById(userId);
    if (!user) throw new ApiException('NOT_FOUND', 'Usuário não encontrado');
    return MeSchema.parse({
      id: user.id,
      email: user.email,
      name: user.name,
      sex: user.sex,
      birthDate: user.birthDate ? user.birthDate.toISOString().slice(0, 10) : null,
      heightCm: user.heightCm,
      activityLevel: user.activityLevel,
      theme: user.theme,
      createdAt: user.createdAt.toISOString(),
      latestWeight: await this.weights.latest(userId),
    });
  }
}
