import { todayLocal } from '@vega/domain';
import { Command, CommandRunner, InquirerService, Option } from 'nest-commander';
import { AccountService } from '../account/account.service.js';
import { ApiException } from '../common/api-exception.js';
import { passwordProblem } from './password.questions.js';

interface UserCreateOptions {
  email?: string;
  name?: string;
  passwordStdin?: boolean;
}

const readStdin = async (): Promise<string> => {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString('utf8').replace(/\r?\n$/, '');
};

const fail = (message: string): void => {
  console.error(message);
  process.exitCode = 1;
};

@Command({
  name: 'user:create',
  description: 'Cria um usuário com as refeições e a meta padrão',
})
export class UserCreateCommand extends CommandRunner {
  constructor(
    private readonly account: AccountService,
    private readonly inquirer: InquirerService,
  ) {
    super();
  }

  @Option({ flags: '--email <email>', description: 'E-mail do usuário' })
  parseEmail(value: string) {
    return value;
  }

  @Option({ flags: '--name <name>', description: 'Nome do usuário' })
  parseName(value: string) {
    return value;
  }

  @Option({ flags: '--password-stdin', description: 'Lê a senha da entrada padrão' })
  parsePasswordStdin() {
    return true;
  }

  async run(_params: string[], options: UserCreateOptions = {}): Promise<void> {
    const email = options.email?.trim();
    const name = options.name?.trim();
    if (!email || !name) return fail('Informe --email e --name');

    const password = options.passwordStdin ? await readStdin() : await this.askPassword();
    const problem = passwordProblem(password);
    if (problem) return fail(problem);

    try {
      const me = await this.account.createUserWithDefaults({
        email,
        name,
        password,
        today: todayLocal(),
      });
      console.log(`Usuário criado: ${me.email} (${me.id})`);
    } catch (error) {
      if (error instanceof ApiException && error.getStatus() === 409) {
        return fail(`Já existe um usuário com o e-mail ${email}`);
      }
      throw error;
    }
  }

  private async askPassword(): Promise<string> {
    const answers = await this.inquirer.ask<{ password: string }>('password', undefined);
    return answers.password;
  }
}
