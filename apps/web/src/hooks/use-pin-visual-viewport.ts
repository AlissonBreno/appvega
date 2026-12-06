import { useEffect } from 'react';

const FIELD = 'input, textarea, select';
/** Folga entre o campo e a barra de atalhos do teclado do iPhone. */
const GAP = 16;

const pinDocument = () => {
  if (window.scrollX !== 0 || window.scrollY !== 0) window.scrollTo(0, 0);
};

const isField = (target: EventTarget | null): target is HTMLElement =>
  target instanceof HTMLElement && target.matches(FIELD);

/** Traz o campo para dentro de `#conteudo`, acima da área visível, sem rolar o documento. */
const revealField = (target: HTMLElement) => {
  const scroller = document.getElementById('conteudo');
  if (!scroller?.contains(target)) return;
  const scrollerRect = scroller.getBoundingClientRect();
  const rect = target.getBoundingClientRect();
  const visibleBottom = window.visualViewport?.height ?? window.innerHeight;
  if (rect.bottom > visibleBottom - GAP) {
    scroller.scrollTop += rect.bottom - (visibleBottom - GAP);
  } else if (rect.top < scrollerRect.top + GAP) {
    scroller.scrollTop -= scrollerRect.top + GAP - rect.top;
  }
};

/** O teclado muda `visualViewport` depois do foco. Mede de novo com o campo que está ativo. */
const settle = () => {
  pinDocument();
  const active = document.activeElement;
  if (!isField(active)) return;
  revealField(active);
};

/**
 * Enquanto a casca está montada, o documento não pode rolar. O Safari do iPhone,
 * ao trocar o foco entre inputs, soma o deslocamento da viewport visual e empurra
 * a casca para cima, revelando o fundo do `body`. O teclado só encolhe a área
 * visível no `resize` da viewport, depois do foco: é aí que o campo sobe.
 */
export const usePinVisualViewport = () => {
  useEffect(() => {
    const root = document.documentElement;
    root.classList.add('shell-locked');

    const onFocusIn = (event: FocusEvent) => {
      if (!isField(event.target)) return;
      pinDocument();
      requestAnimationFrame(settle);
    };

    const viewport = window.visualViewport;
    viewport?.addEventListener('resize', settle);
    viewport?.addEventListener('scroll', settle);
    window.addEventListener('scroll', settle);
    document.addEventListener('focusin', onFocusIn);
    return () => {
      root.classList.remove('shell-locked');
      viewport?.removeEventListener('resize', settle);
      viewport?.removeEventListener('scroll', settle);
      window.removeEventListener('scroll', settle);
      document.removeEventListener('focusin', onFocusIn);
    };
  }, []);
};
