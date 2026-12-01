import { config } from 'zod/v4/core';

/**
 * Desliga o JIT do zod antes de qualquer schema ser criado (é o primeiro import do `main.tsx`).
 * Sem isto, o zod testa `new Function("")` ao criar o primeiro `z.object`; a CSP
 * (`script-src 'self'`, sem `'unsafe-eval'`) bloqueia e o navegador registra uma violação, mesmo
 * com o zod engolindo o erro. Importa só o `config` do core: o resto do zod continua fora do
 * pacote inicial.
 */
config({ jitless: true });
