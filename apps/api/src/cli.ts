import 'reflect-metadata';
import { CommandFactory } from 'nest-commander';
import { CliModule } from './cli/cli.module.js';

const bootstrap = async () => {
  await CommandFactory.run(CliModule, {
    logger: ['error', 'warn'],
    // Erros inesperados já foram impressos pelo comando; só garante o código de saída.
    errorHandler: (error) => {
      console.error(error.message);
      process.exitCode = 1;
    },
  });
};

void bootstrap();
