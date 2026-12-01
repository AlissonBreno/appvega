import type { PipeTransform } from '@nestjs/common';
import type { z } from 'zod';
import { ApiException } from './api-exception.js';

/**
 * Valida e transforma a entrada com um schema zod do `@vega/domain`.
 * Falha com 400 `VALIDATION` e `fields` (caminho → primeira mensagem do campo).
 */
export class ZodValidationPipe<S extends z.ZodType> implements PipeTransform<unknown, z.output<S>> {
  constructor(private readonly schema: S) {}

  transform(value: unknown): z.output<S> {
    const result = this.schema.safeParse(value);
    if (result.success) return result.data;

    const fields: Record<string, string> = {};
    for (const issue of result.error.issues) {
      const key = issue.path.length > 0 ? issue.path.map(String).join('.') : '_';
      fields[key] ??= issue.message;
    }
    throw new ApiException('VALIDATION', 'Dados inválidos', fields);
  }
}
