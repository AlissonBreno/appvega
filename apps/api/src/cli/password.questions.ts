import { Question, QuestionSet } from 'nest-commander';

export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 256;

export const passwordProblem = (password: string): string | null => {
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `A senha deve ter pelo menos ${MIN_PASSWORD_LENGTH} caracteres`;
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    return `A senha deve ter no máximo ${MAX_PASSWORD_LENGTH} caracteres`;
  }
  return null;
};

@QuestionSet({ name: 'password' })
export class PasswordQuestions {
  @Question({
    name: 'password',
    type: 'password',
    mask: '*',
    message: 'Senha:',
    validate: (input: string) => passwordProblem(input) ?? true,
  })
  parsePassword(value: string) {
    return value;
  }

  @Question({
    name: 'confirmation',
    type: 'password',
    mask: '*',
    message: 'Repita a senha:',
    validate: (input: string, answers?: { password?: string }) =>
      input === answers?.password ? true : 'As senhas não conferem',
  })
  parseConfirmation(value: string) {
    return value;
  }
}
