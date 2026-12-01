import { HttpException } from '@nestjs/common';
import type { ApiError, ApiErrorCode } from '@vega/domain';

const STATUS_BY_CODE = {
  VALIDATION: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  UNPROCESSABLE: 422,
  TOO_MANY_REQUESTS: 429,
  INTERNAL: 500,
} as const satisfies Record<ApiErrorCode, number>;

/**
 * Erro de negócio já no formato da API. É a forma de responder com uma mensagem própria:
 * as demais `HttpException` recebem a mensagem padrão do status (ver `ApiExceptionFilter`).
 */
export class ApiException extends HttpException {
  constructor(code: ApiErrorCode, message: string, fields?: Record<string, string>) {
    const body: ApiError = { error: fields ? { code, message, fields } : { code, message } };
    super(body, STATUS_BY_CODE[code]);
  }
}
