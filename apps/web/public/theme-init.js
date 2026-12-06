// Aplica a classe `dark` antes de o React montar, para a tela não piscar no tema errado.
// Arquivo externo (e não <script> inline) por causa da CSP `script-src 'self'`.
// Mesma regra do ThemeProvider: 'dark', 'light' ou 'system' (segue o sistema).
(function () {
  var theme = 'system';
  try {
    var stored = localStorage.getItem('vega:theme');
    if (stored === 'dark' || stored === 'light' || stored === 'system') theme = stored;
  } catch {
    // Sem storage (modo privado): segue o sistema.
  }
  var dark =
    theme === 'dark' ||
    (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
})();
