/** Sobre: só a versão do web (D6, `__APP_VERSION__` do package.json) e a fonte da TACO (RNF14). */
export function AboutCard() {
  return (
    <div className="flex flex-col gap-1 text-sm text-text-muted">
      <p className="tabular-nums">App v{__APP_VERSION__}</p>
      <p>Fonte: TACO (NEPA/UNICAMP)</p>
    </div>
  );
}
