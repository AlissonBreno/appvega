// Orçamento de JS inicial: entry <script type="module"> + <link rel="modulepreload"> de dist/index.html.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

export const LIMIT_BYTES = 200 * 1024;

const attr = (tag, name) => new RegExp(`\\s${name}\\s*=\\s*["']([^"']+)["']`, 'i').exec(tag)?.[1];
const isJs = (path) => /\.m?js$/i.test(path.split(/[?#]/)[0] ?? '');

/** Caminhos (relativos a dist/) dos JS carregados já no início. */
export function initialJsPaths(html) {
  const paths = [];
  for (const [tag] of html.matchAll(/<script\b[^>]*>/gi)) {
    const src = attr(tag, 'src');
    if (src && /\stype\s*=\s*["']module["']/i.test(tag) && isJs(src)) paths.push(src);
  }
  for (const [tag] of html.matchAll(/<link\b[^>]*>/gi)) {
    const href = attr(tag, 'href');
    if (href && /\srel\s*=\s*["']modulepreload["']/i.test(tag) && isJs(href)) paths.push(href);
  }
  if (paths.length === 0) throw new Error('Nenhum JS inicial encontrado em index.html');
  return [...new Set(paths)].map((p) => p.replace(/^\.?\//, ''));
}

/** Tamanho gzip por arquivo e total; `read` devolve o conteúdo de um caminho. */
export function measureGzip(paths, read) {
  const files = paths.map((path) => ({ path, bytes: gzipSync(read(path), { level: 9 }).length }));
  return { files, total: files.reduce((sum, f) => sum + f.bytes, 0) };
}

function main() {
  const dist = fileURLToPath(new URL('../dist/', import.meta.url));
  const paths = initialJsPaths(readFileSync(join(dist, 'index.html'), 'utf8'));
  const { files, total } = measureGzip(paths, (p) => readFileSync(join(dist, p)));
  for (const f of files) console.log(`${(f.bytes / 1024).toFixed(2)} KB gzip  ${f.path}`);
  console.log(`Total: ${(total / 1024).toFixed(2)} KB gzip (limite ${LIMIT_BYTES / 1024} KB)`);
  if (total > LIMIT_BYTES) {
    console.error('JS inicial acima do orçamento.');
    process.exit(1);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
