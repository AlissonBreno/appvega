import { testDatabaseUrl } from './db.js';

// Roda antes de cada arquivo de teste (setupFiles), antes de qualquer import de `src/`.
process.env.DATABASE_URL = testDatabaseUrl();
process.env.JWT_SECRET ??= 'test-jwt-secret-with-at-least-32-characters';
process.env.COOKIE_SECURE ??= 'false';
process.env.NODE_ENV = 'test';
