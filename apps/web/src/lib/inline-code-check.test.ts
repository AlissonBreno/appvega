import { describe, expect, it } from 'vitest';
import { findInlineCode } from '../../scripts/check-inline-code.mjs';

describe('findInlineCode', () => {
  it('aceita scripts externos, links e meta', () => {
    const html = `<!doctype html><html><head>
<meta name="theme-color" content="#10B37D">
<script src="/theme-init.js"></script>
<script type="module" crossorigin src="/assets/index-abc.js"></script>
<script id="vite-plugin-pwa:register-sw" src="/registerSW.js"></script>
<link rel="stylesheet" crossorigin href="/assets/index-x.css">
<link rel="manifest" href="/manifest.webmanifest">
</head><body><div id="root"></div></body></html>`;
    expect(findInlineCode(html)).toEqual([]);
  });

  it('acusa <script> sem src, mesmo vazio', () => {
    expect(findInlineCode('<script>alert(1)</script>')).toHaveLength(1);
    expect(findInlineCode('<script type="module"></script>')).toHaveLength(1);
  });

  it('acusa <style> e atributos style', () => {
    expect(findInlineCode('<style>body{}</style>')).toHaveLength(1);
    expect(findInlineCode('<div style="color:red"></div>')).toHaveLength(1);
  });

  it('acusa manipuladores de evento inline', () => {
    expect(findInlineCode('<img src="x.png" onerror="go()">')).toHaveLength(1);
    expect(findInlineCode("<body onload='go()'>")).toHaveLength(1);
  });

  it('não confunde atributos data-on* ou textos com on=', () => {
    expect(findInlineCode('<div data-onload="x" id="online"></div>')).toEqual([]);
  });
});
