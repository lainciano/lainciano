import type { LayerPuzzle, Line } from "../layers/types";
import { createHintLadder, type HintGap } from "../puzzles/hints";
import type { SaveV1 } from "../save/schema";

/**
 * Escada de pistas ligada à sessão (T12). O relógio só corre "ativo" (jogo vivo, andando, sem painel: ler o bilhete
 * não conta como estar parado); um passo dado no puzzle (o save mudou de passos), em qualquer modo, zera o relógio.
 * Cada pista sai como fala de pista (`hint: true`: espera a fala da história, ver `shell/lineQueue.ts`) e a camada
 * grava que ela saiu (recarregar não repete; a 3ª libera o forçar). Resolvido, a escada para.
 */

/** Ritmo das pistas no jogo (s): a 1ª aos 150, as seguintes a cada 120 (pendência #5, proposta). `?debug=1&hintgap=2` acelera para teste. */
export const HINT_TIMING = { first: 150, next: 120 } as const;

/** O intervalo pedido por `?hintgap=N` (só com debug), ou `null`: sem pedido a escada usa o padrão do puzzle (ou `HINT_TIMING`). */
export function hintGapFrom(search: string, debug: boolean): number | null {
  if (!debug) return null;
  const raw = new URLSearchParams(search).get("hintgap");
  const n = raw === null ? Number.NaN : Number(raw);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** O relógio da escada corre só andando, sem painel e sem "pausado" (mouse solto pelo Esc). */
export function hintClockRuns(mode: string, paused: boolean): boolean {
  return mode === "walk" && !paused;
}

export type HintDriver = { update(dt: number, active: boolean): void };

export function createHintDriver(puzzle: LayerPuzzle, save: () => SaveV1, gap: HintGap, say: (l: Line) => void): HintDriver {
  const ladder = createHintLadder(puzzle.hints, gap, puzzle.given(save()));
  let steps = puzzle.steps(save());
  return {
    update(dt, active) {
      const s = save();
      if (puzzle.solved(s)) return;
      // puzzle opcional: a escada só corre depois de a pessoa ter visto o relógio ou a gaveta
      if (puzzle.ready && !puzzle.ready(s)) {
        ladder.progress();
        return;
      }
      const now = puzzle.steps(s);
      if (now !== steps) {
        steps = now;
        ladder.progress();
      }
      if (!active) return;
      const text = ladder.update(dt);
      if (text === null) return;
      puzzle.hint();
      say({ text, kind: "speech", hint: true, ...(puzzle.voice ? { label: puzzle.voice } : {}) });
    },
  };
}
