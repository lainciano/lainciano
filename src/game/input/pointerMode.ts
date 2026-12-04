/**
 * Modo de entrada pelo último ponteiro usado (controles R26): a mídia do aparelho só dá o valor inicial; depois manda o
 * `pointerType` de cada `pointerdown` (mouse no iPad trava; dedo no notebook toca). O comportamento troca na hora;
 * os rótulos ("E", "segure", os botões do toque) esperam 300 ms, para não piscar. Lógica pura (o relógio é o do
 * `setTimeout`, que os testes trocam).
 */
export const LABEL_DELAY_MS = 300;

export type PointerMode = {
  /** O último ponteiro foi dedo ou caneta (vale já: travar o mouse, folga do toque, gestos). */
  coarse(): boolean;
  /** O mesmo, com o atraso dos rótulos. */
  labelsCoarse(): boolean;
  /** `pointerType` de um `pointerdown`; vazio (evento sintético) não diz nada. */
  note(pointerType: string): void;
  dispose(): void;
};

export function createPointerMode(initial: boolean, onLabels?: (coarse: boolean) => void, delay = LABEL_DELAY_MS): PointerMode {
  let now = initial;
  let labels = initial;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const cancel = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };
  return {
    coarse: () => now,
    labelsCoarse: () => labels,
    note(type) {
      if (!type) return;
      const next = type !== "mouse";
      if (next === now) return;
      now = next;
      cancel();
      if (next === labels) return;
      timer = setTimeout(() => {
        timer = null;
        labels = next;
        onLabels?.(next);
      }, delay);
    },
    dispose: cancel,
  };
}
