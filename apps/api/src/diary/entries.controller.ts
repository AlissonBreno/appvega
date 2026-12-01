import { Body, Controller, Delete, HttpCode, Param, Patch } from '@nestjs/common';
import { type Entry, type PatchEntryBody, PatchEntryBodySchema } from '@vega/domain';
import { z } from 'zod';
import { CurrentUser } from '../common/current-user.decorator.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { DaysService } from './days.service.js';

const IdParamSchema = z.uuid();

@Controller('entries')
export class EntriesController {
  constructor(private readonly days: DaysService) {}

  @Patch(':id')
  patch(
    @CurrentUser() userId: string,
    @Param('id', new ZodValidationPipe(IdParamSchema)) id: string,
    @Body(new ZodValidationPipe(PatchEntryBodySchema)) body: PatchEntryBody,
  ): Promise<Entry> {
    return this.days.patchEntry(userId, id, body.grams);
  }

  @Delete(':id')
  @HttpCode(204)
  delete(
    @CurrentUser() userId: string,
    @Param('id', new ZodValidationPipe(IdParamSchema)) id: string,
  ): Promise<void> {
    return this.days.deleteEntry(userId, id);
  }
}
