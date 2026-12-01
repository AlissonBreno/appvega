import { Body, Controller, Get, Param, Post, Res } from '@nestjs/common';
import {
  type BatchResponse,
  type CreateBatchBody,
  CreateBatchBodySchema,
  type Day,
  isoDaySchema,
} from '@vega/domain';
import type { Response } from 'express';
import { CurrentUser } from '../common/current-user.decorator.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { DaysService } from './days.service.js';

@Controller('days')
export class DaysController {
  constructor(private readonly days: DaysService) {}

  @Get(':date')
  get(
    @CurrentUser() userId: string,
    @Param('date', new ZodValidationPipe(isoDaySchema)) date: string,
  ): Promise<Day> {
    return this.days.getDay(userId, date);
  }

  /** 201 quando o lote é novo; 200 quando é reenvio de um lote já confirmado. */
  @Post(':date/batches')
  async confirmBatch(
    @CurrentUser() userId: string,
    @Param('date', new ZodValidationPipe(isoDaySchema)) date: string,
    @Body(new ZodValidationPipe(CreateBatchBodySchema)) body: CreateBatchBody,
    @Res({ passthrough: true }) res: Response,
  ): Promise<BatchResponse> {
    const result = await this.days.confirmBatch(userId, date, body);
    res.status(result.created ? 201 : 200);
    return result.body;
  }
}
