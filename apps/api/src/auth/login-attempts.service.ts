import { Injectable } from '@nestjs/common';

export const LOGIN_WINDOW_MS = 15 * 60_000;
export const LOGIN_MAX_FAILURES = 5;
// Acima disso, uma varredura remove as chaves sem falhas na janela (limita a memória sob ataque).
const SWEEP_THRESHOLD = 10_000;

const normalizeEmail = (email: string) => email.trim().toLowerCase();

/**
 * Limite de falhas de login, em memória (a API tem uma única instância).
 * Dois contadores independentes, por e-mail normalizado e por IP, com janela deslizante de
 * 15 min: com 5 falhas ou mais em qualquer um, o login fica bloqueado até a falha mais
 * antiga sair da janela.
 */
@Injectable()
export class LoginAttemptsService {
  private readonly byEmail = new Map<string, number[]>();
  private readonly byIp = new Map<string, number[]>();

  isBlocked(email: string, ip: string): boolean {
    const now = Date.now();
    return (
      this.recent(this.byEmail, normalizeEmail(email), now).length >= LOGIN_MAX_FAILURES ||
      this.recent(this.byIp, ip, now).length >= LOGIN_MAX_FAILURES
    );
  }

  /**
   * Conta uma falha nos dois contadores e devolve o instante registrado. O login chama isto
   * logo depois de `isBlocked`, de forma síncrona e antes de verificar a senha (que é
   * assíncrona): assim requisições simultâneas não passam todas pela checagem. Se a senha
   * estiver certa, `reset(email)` e `releaseIp(ip, at)` desfazem a reserva.
   */
  registerFailure(email: string, ip: string): number {
    const now = Date.now();
    this.push(this.byEmail, normalizeEmail(email), now);
    this.push(this.byIp, ip, now);
    return now;
  }

  /** Remove uma única falha do IP, a registrada em `at` (reserva de um login bem-sucedido). */
  releaseIp(ip: string, at: number): void {
    this.releaseOne(this.byIp, ip, at);
  }

  /**
   * Desfaz a reserva dos dois contadores quando a verificação nem chegou a um resultado
   * (banco ou hash fora do ar). Uma senha errada continua contando.
   */
  release(email: string, ip: string, at: number): void {
    this.releaseOne(this.byEmail, normalizeEmail(email), at);
    this.releaseOne(this.byIp, ip, at);
  }

  /** Zera o contador do e-mail (login bem-sucedido). O do IP continua. */
  reset(email: string): void {
    this.byEmail.delete(normalizeEmail(email));
  }

  /** Só para testes: esquece todas as falhas. */
  clear(): void {
    this.byEmail.clear();
    this.byIp.clear();
  }

  private releaseOne(map: Map<string, number[]>, key: string, at: number): void {
    const failures = map.get(key);
    const index = failures?.lastIndexOf(at) ?? -1;
    if (!failures || index < 0) return;
    failures.splice(index, 1);
    if (failures.length === 0) map.delete(key);
  }

  private push(map: Map<string, number[]>, key: string, now: number) {
    if (map.size >= SWEEP_THRESHOLD) this.sweep(map, now);
    const failures = this.recent(map, key, now);
    failures.push(now);
    map.set(key, failures);
  }

  /** Falhas ainda dentro da janela; descarta as vencidas (e a chave, se ficar vazia). */
  private recent(map: Map<string, number[]>, key: string, now: number): number[] {
    const failures = (map.get(key) ?? []).filter((at) => now - at < LOGIN_WINDOW_MS);
    if (failures.length === 0) map.delete(key);
    else map.set(key, failures);
    return failures;
  }

  private sweep(map: Map<string, number[]>, now: number) {
    for (const key of [...map.keys()]) this.recent(map, key, now);
  }
}
