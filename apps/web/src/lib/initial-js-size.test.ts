import { describe, expect, it } from 'vitest';
import { initialJsPaths, measureGzip } from '../../scripts/initial-js-size.mjs';

const html = `<!doctype html><html><head>
<script src="/theme-init.js"></script>
<script type="module" crossorigin src="/assets/index-abc.js"></script>
<link rel="modulepreload" crossorigin href="/assets/vendor-def.js">
<link rel="modulepreload" href="/assets/data.json">
<link rel="stylesheet" crossorigin href="/assets/index-x.css">
</head><body></body></html>`;

describe('initialJsPaths', () => {
  it('coleta o entry module e os modulepreload JS, sem scripts clássicos, css ou json', () => {
    expect(initialJsPaths(html)).toEqual(['assets/index-abc.js', 'assets/vendor-def.js']);
  });

  it('falha quando não há JS inicial', () => {
    expect(() => initialJsPaths('<html><head></head></html>')).toThrow(/nenhum/i);
  });
});

describe('measureGzip', () => {
  it('soma o gzip dos arquivos lidos', () => {
    const files = new Map([['a.js', 'x'.repeat(1000)]]);
    const result = measureGzip(['a.js'], (p: string) => Buffer.from(files.get(p) ?? ''));
    expect(result.total).toBeGreaterThan(0);
    expect(result.total).toBeLessThan(1000);
    expect(result.files[0]?.path).toBe('a.js');
  });
});
