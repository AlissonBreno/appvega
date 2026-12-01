const KEY = 'vega:preload-reload';
const WINDOW_MS = 10_000;

/** Evita laço de recarga: só recarrega se a última recarga foi há mais de 10 s. */
export function shouldReload(now: number, last: number | null): boolean {
  if (last === null || Number.isNaN(last)) return true;
  return now - last > WINDOW_MS;
}

/** Handler de `vite:preloadError`: recarrega no máximo uma vez a cada 10 s. */
export function handlePreloadError(): void {
  const now = Date.now();
  let last: number | null = null;
  try {
    const raw = sessionStorage.getItem(KEY);
    last = raw === null ? null : Number(raw);
  } catch {
    // sem sessionStorage: segue e recarrega uma vez
  }
  if (!shouldReload(now, last)) return;
  try {
    sessionStorage.setItem(KEY, String(now));
  } catch {
    // ignorado
  }
  window.location.reload();
}
