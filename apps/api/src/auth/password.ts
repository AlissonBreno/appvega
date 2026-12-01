import { type Algorithm, hash, verify } from '@node-rs/argon2';

// `Algorithm` é um const enum ambiente (inacessível com isolatedModules): 2 = Argon2id.
const ARGON2ID: Algorithm = 2;

// Parâmetros mínimos recomendados pela OWASP para argon2id (19 MiB, 2 iterações, 1 thread).
const OPTIONS = { algorithm: ARGON2ID, memoryCost: 19_456, timeCost: 2, parallelism: 1 };

export const hashPassword = (password: string) => hash(password, OPTIONS);

/** Compara em tempo constante (feito pelo argon2). Um hash malformado conta como senha errada. */
export const verifyPassword = async (passwordHash: string, password: string) => {
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
};
