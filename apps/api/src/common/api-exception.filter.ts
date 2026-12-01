import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { ApiError, ApiErrorCode } from '@vega/domain';
import type { Request, Response } from 'express';
import { ApiException } from './api-exception.js';

const CODE_BY_STATUS: Partial<Record<number, ApiErrorCode>> = {
  400: 'VALIDATION',
  401: 'UNAUTHORIZED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  413: 'VALIDATION',
  415: 'VALIDATION',
  422: 'UNPROCESSABLE',
  429: 'TOO_MANY_REQUESTS',
};

const DEFAULT_MESSAGE: Record<ApiErrorCode, string> = {
  VALIDATION: 'Requisição inválida',
  UNAUTHORIZED: 'Não autenticado',
  FORBIDDEN: 'Acesso negado',
  NOT_FOUND: 'Não encontrado',
  CONFLICT: 'Conflito com dados existentes',
  UNPROCESSABLE: 'Operação não permitida',
  TOO_MANY_REQUESTS: 'Muitas tentativas. Tente novamente mais tarde.',
  INTERNAL: 'Erro interno',
};

const PAYLOAD_TOO_LARGE_MESSAGE = 'Corpo da requisição muito grande';

/**
 * Erro de cliente vindo dos middlewares do Express (body-parser: 413, charset/encoding não
 * suportados etc.), no formato do pacote `http-errors`. É esperado: não vai para o log.
 * O JSON malformado não passa por aqui: o Nest já o converte em `BadRequestException`.
 */
const isExpressClientError = (err: unknown): err is { status: number } => {
  if (typeof err !== 'object' || err === null) return false;
  const { status, expose, type } = err as { status?: unknown; expose?: unknown; type?: unknown };
  return (
    typeof status === 'number' &&
    status >= 400 &&
    status < 500 &&
    expose === true &&
    typeof type === 'string'
  );
};

const errorBody = (code: ApiErrorCode, status: number): ApiError => ({
  error: {
    code,
    message: status === 413 ? PAYLOAD_TOO_LARGE_MESSAGE : DEFAULT_MESSAGE[code],
  },
});

/**
 * Converte toda exceção no formato `{error: {code, message, fields?}}` da API.
 * - `ApiException`: responde com o corpo dela (mensagem própria e `fields`).
 * - Outras `HttpException` de status conhecido: código do status e mensagem padrão (não ecoa a
 *   mensagem interna, que pode ser em inglês ou trazer detalhes do parser).
 * - `HttpException` de outros status (ex.: o 503 do health): resposta original, sem alteração.
 * - Qualquer outra coisa: 500 `INTERNAL` com "Erro interno", sem stack no corpo; o detalhe vai
 *   só para o log. Erros esperados de cliente nunca são logados.
 */
@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('ApiExceptionFilter');

  catch(exception: unknown, host: ArgumentsHost) {
    const http = host.switchToHttp();
    const res = http.getResponse<Response>();
    const req = http.getRequest<Request>();

    const [status, body] = this.resolve(exception, req);
    if (res.headersSent) return;
    res.status(status).json(body);
  }

  private resolve(exception: unknown, req: Request): [number, unknown] {
    if (exception instanceof ApiException) {
      return [exception.getStatus(), exception.getResponse()];
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const code = CODE_BY_STATUS[status];
      if (code) return [status, errorBody(code, status)];
      if (status < 500 || status === HttpStatus.SERVICE_UNAVAILABLE) {
        return [status, exception.getResponse()];
      }
      // Demais 5xx lançados explicitamente: tratados como inesperados.
    } else if (isExpressClientError(exception)) {
      const status = exception.status;
      return [status, errorBody(CODE_BY_STATUS[status] ?? 'VALIDATION', status)];
    }

    this.logger.error(
      `${req.method} ${req.originalUrl.split('?')[0]} → erro inesperado: ${describe(exception)}`,
      exception instanceof Error ? exception.stack : undefined,
    );
    return [HttpStatus.INTERNAL_SERVER_ERROR, errorBody('INTERNAL', 500)];
  }
}

const describe = (exception: unknown) =>
  exception instanceof Error ? `${exception.name}: ${exception.message}` : String(exception);
