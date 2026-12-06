import { Controller, Get, Module } from '@nestjs/common';
import { CurrentUser } from '../../src/common/current-user.decorator.js';

/**
 * Rotas usadas só pelos testes (guarda JWT global e erro inesperado). Nunca entra no AppModule.
 */
@Controller('__test')
export class ProtectedTestController {
  @Get('protected')
  protected(@CurrentUser() userId: string) {
    return { userId };
  }

  @Get('boom')
  boom(): never {
    throw new Error('segredo interno: conexão com 10.0.0.5 recusada');
  }
}

@Module({ controllers: [ProtectedTestController] })
export class TestRoutesModule {}
