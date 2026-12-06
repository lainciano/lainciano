/**
 * O QTE do isqueiro (ideia do dono, 06/12): sentado na cadeira da varanda, com o maço na mão e o isqueiro, a pessoa
 * risca a pedra apertando E em compasso. Três riscadas no ritmo (intervalo entre `QTE.min` e `QTE.max`) e a chama pega;
 * fora do ritmo a pedra só solta faísca e a conta recomeça (errar não pune, não há tempo esgotando). Com movimento
 * reduzido, uma riscada acende. Lógica pura: quem chama dá o tempo; o desenho das mãos (F4) se liga em `phase`.
 */

export const QTE = {
  /**
   * Intervalo aceito entre duas riscadas (s): nem nervoso demais, nem parado. Largo de propósito: num aparelho lento a
   * tecla só é lida entre quadros (até ~0,3 s de tremor), e errar não pune.
   */
  min: 0.2,
  max: 1.4,
  /** Riscadas no ritmo para a chama pegar. */
  need: 3,
} as const;

/** Fase para as mãos (F4): parado com o isqueiro na mão, riscando (faísca), aceso. */
export type QtePhase = "pronto" | "faisca" | "aceso";
export type QteStrike = { phase: QtePhase; streak: number; inRhythm: boolean };

export function createLighterQte(o: { reduced: () => boolean; need?: number }) {
  const need = o.need ?? QTE.need;
  let last = -Infinity;
  let streak = 0;
  let phase: QtePhase = "pronto";
  return {
    get phase() {
      return phase;
    },
    get streak() {
      return streak;
    },
    /** Uma riscada no tempo `t` (s). */
    strike(t: number): QteStrike {
      if (phase === "aceso") return { phase, streak, inRhythm: true };
      const gap = t - last;
      last = t;
      const inRhythm = gap >= QTE.min && gap <= QTE.max;
      streak = streak === 0 || inRhythm ? streak + 1 : 1;
      phase = o.reduced() || streak >= need ? "aceso" : "faisca";
      return { phase, streak, inRhythm: streak === 1 || inRhythm };
    },
    reset() {
      last = -Infinity;
      streak = 0;
      phase = "pronto";
    },
  };
}

export type LighterQte = ReturnType<typeof createLighterQte>;
