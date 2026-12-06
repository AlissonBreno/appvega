import { describe, expect, it } from 'vitest';
import { missingSwUpdateCalls } from '../../scripts/check-sw-update.mjs';

// Trechos do sw.js que o generateSW (Workbox) emite.
const MESSAGE_ONLY =
  'define(["./workbox-1"],(function(s){"use strict";self.addEventListener("message",s=>{s.data&&"SKIP_WAITING"===s.data.type&&self.skipWaiting()}),s.precacheAndRoute([],{})}));';
const WITH_UPDATE =
  'define(["./workbox-1"],(function(s){"use strict";self.skipWaiting(),s.clientsClaim(),s.precacheAndRoute([],{})}));';

describe('missingSwUpdateCalls', () => {
  it('aceita o sw.js que assume na hora (skipWaiting e clientsClaim no topo)', () => {
    expect(missingSwUpdateCalls(WITH_UPDATE)).toEqual([]);
  });

  it('acusa os dois quando o skipWaiting só existe no handler de mensagem SKIP_WAITING', () => {
    expect(missingSwUpdateCalls(MESSAGE_ONLY)).toEqual(['skipWaiting', 'clientsClaim']);
  });

  it('acusa só o clientsClaim quando falta ele', () => {
    expect(missingSwUpdateCalls('self.skipWaiting(),s.precacheAndRoute([],{})')).toEqual([
      'clientsClaim',
    ]);
  });
});
