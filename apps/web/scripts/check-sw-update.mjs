// Atualização do app instalado: o sw.js novo precisa assumir na hora (skipWaiting) e controlar as
// abas abertas (clientsClaim). Sem isso, o app instalado roda a versão antiga até todas as janelas
// fecharem. Com `injectRegister: 'script'`, o vite-plugin-pwa não liga isso sozinho.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Chamadas que faltam no sw.js. O skipWaiting do handler de mensagem SKIP_WAITING não conta. */
export function missingSwUpdateCalls(source) {
  const outsideMessageHandler = source.replace(
    /self\.addEventListener\(\s*["']message["'][^}]*\}\s*\)/g,
    '',
  );
  const missing = [];
  if (!/\bskipWaiting\(\)/.test(outsideMessageHandler)) missing.push('skipWaiting');
  if (!/\bclientsClaim\(\)/.test(outsideMessageHandler)) missing.push('clientsClaim');
  return missing;
}

function main() {
  const dist = fileURLToPath(new URL('../dist/', import.meta.url));
  const missing = missingSwUpdateCalls(readFileSync(join(dist, 'sw.js'), 'utf8'));
  if (missing.length > 0) {
    console.error(`dist/sw.js sem ${missing.join(' e ')}: o app instalado não se atualizaria.`);
    process.exit(1);
  }
  console.log('dist/sw.js com skipWaiting e clientsClaim.');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
