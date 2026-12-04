import { useState, type TouchEvent } from "react";
import { createSwipeDown } from "./panelStack";

/**
 * Arrastar para baixo fecha o painel (controles R15). Só toque (eventos de toque: o mouse nunca dispara, e a rolagem
 * nativa não engole o fim do gesto). Com o dedo sobre um texto já rolado, arrastar para baixo é rolar de volta, não
 * fechar; um 2º dedo desiste.
 */
export function useSwipeClose(onClose: () => void) {
  const [swipe] = useState(createSwipeDown);
  return {
    onTouchStart(e: TouchEvent<HTMLElement>) {
      const panel = e.currentTarget;
      if (e.touches.length !== 1 || scrolled(e.target as Element, panel)) {
        swipe.cancel();
        return;
      }
      swipe.start(e.touches[0].clientX, e.touches[0].clientY, panel.getBoundingClientRect().top);
    },
    onTouchEnd(e: TouchEvent<HTMLElement>) {
      const t = e.changedTouches[0];
      if (!swipe.end(t.clientX, t.clientY)) return;
      // o toque que fechou não vira clique no que está embaixo
      if (e.cancelable) e.preventDefault();
      onClose();
    },
    onTouchCancel: () => swipe.cancel(),
  };
}

/** Algum elemento entre o alvo e o painel está rolado para baixo. */
function scrolled(target: Element | null, panel: Element): boolean {
  for (let el = target; el; el = el === panel ? null : el.parentElement) if (el.scrollTop > 0) return true;
  return false;
}
