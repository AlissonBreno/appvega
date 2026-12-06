import { useId } from 'react';

/** Sobre: versão do web (D6) e a fonte da TACO (RNF14), no cartão do protótipo. */
export function AboutCard() {
  const headingId = useId();
  return (
    <section
      aria-labelledby={headingId}
      className="flex flex-col items-center gap-2 rounded-2xl bg-surface-nested px-6 py-9 text-center"
    >
      <h2 id={headingId} className="text-xl leading-6 font-bold text-text">
        VEGA · Nutrição fácil
      </h2>
      <p className="font-mono text-[13px] leading-5 text-text-muted tabular-nums">v{__APP_VERSION__}</p>
      <p className="text-sm leading-[21px] text-text-muted">
        Auxilia o monitoramento nutricional e não substitui acompanhamento clínico.
      </p>
      <p className="text-sm leading-[21px] text-text-muted">Fonte: TACO (NEPA/UNICAMP)</p>
    </section>
  );
}
