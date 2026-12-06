import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { usePinVisualViewport } from './use-pin-visual-viewport';

type Listener = () => void;

const box = (top: number, bottom: number): DOMRect =>
  ({
    top,
    bottom,
    left: 0,
    right: 390,
    width: 390,
    height: bottom - top,
    x: 0,
    y: top,
    toJSON: () => ({}),
  }) as DOMRect;

describe('usePinVisualViewport', () => {
  const cleanups: (() => void)[] = [];

  afterEach(() => {
    cleanups.splice(0).forEach((cleanup) => cleanup());
    document.getElementById('conteudo')?.remove();
    document.documentElement.classList.remove('shell-locked');
  });

  const mount = (heights: { viewport: number; fieldTop: number; fieldBottom: number }) => {
    const listeners: Record<string, Set<Listener>> = { resize: new Set(), scroll: new Set() };
    const viewport = {
      height: heights.viewport,
      addEventListener: (type: string, fn: Listener) => listeners[type]?.add(fn),
      removeEventListener: (type: string, fn: Listener) => listeners[type]?.delete(fn),
    };
    const previous = Object.getOwnPropertyDescriptor(window, 'visualViewport');
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: viewport });
    cleanups.push(() => {
      if (previous) Object.defineProperty(window, 'visualViewport', previous);
      else delete (window as { visualViewport?: VisualViewport }).visualViewport;
    });

    const scroller = document.createElement('div');
    scroller.id = 'conteudo';
    const input = document.createElement('input');
    scroller.append(input);
    document.body.append(scroller);
    scroller.getBoundingClientRect = () => box(0, 800);
    input.getBoundingClientRect = () => box(heights.fieldTop, heights.fieldBottom);

    const hook = renderHook(() => usePinVisualViewport());
    cleanups.push(() => hook.unmount());
    return { input, scroller, viewport, listeners };
  };

  it('não rola no foco enquanto o teclado ainda não encolheu a tela', async () => {
    const { input, scroller } = mount({ viewport: 800, fieldTop: 456, fieldBottom: 500 });
    await act(async () => {
      input.focus();
      await new Promise((resolve) => requestAnimationFrame(resolve));
    });
    expect(scroller.scrollTop).toBe(0);
  });

  it('rola o campo para acima da área visível quando o teclado abre', () => {
    const { input, scroller, viewport, listeners } = mount({
      viewport: 800,
      fieldTop: 456,
      fieldBottom: 500,
    });
    input.focus();
    viewport.height = 320;
    act(() => listeners.resize.forEach((fn) => fn()));
    expect(scroller.scrollTop).toBe(500 - (320 - 16));
  });
});
