// CSP sem 'unsafe-inline' (spec §11.1): o dist/index.html não pode ter <script> ou <style> inline,
// atributos style nem manipuladores de evento (onload=, onclick=...).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Trechos de código inline encontrados no HTML (vazio quando está tudo em arquivos externos). */
export function findInlineCode(html) {
  const found = [];
  for (const [tag] of html.matchAll(/<script\b[^>]*>/gi)) {
    if (!/\ssrc\s*=/i.test(tag)) found.push(tag);
  }
  for (const [tag] of html.matchAll(/<style\b[^>]*>/gi)) found.push(tag);
  for (const [tag] of html.matchAll(/<[a-z][^\s>]*\s[^>]*>/gi)) {
    if (/\s(?:on[a-z]+|style)\s*=/i.test(tag)) found.push(tag);
  }
  return found;
}

function main() {
  const dist = fileURLToPath(new URL('../dist/', import.meta.url));
  const found = findInlineCode(readFileSync(join(dist, 'index.html'), 'utf8'));
  if (found.length > 0) {
    console.error('Código inline em dist/index.html (quebra a CSP):');
    for (const tag of found) console.error(`  ${tag}`);
    process.exit(1);
  }
  console.log('dist/index.html sem script, style ou manipulador de evento inline.');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
