/**
 * Lógica pura das interações da Antessala (B16): o toque duplo do shape (kickflip), o olhar parado na placa (vira
 * gravura) e as chaves do save. Sem three, sem DOM: o `interact.test.ts` prova cada regra com números.
 */

/** Janela do toque duplo no shape (s): dois E em menos que isto é o kickflip. */
export const DOUBLE_TAP_S = 0.4;

export type DoubleTap = {
  /** Um E agora (`now` em segundos do relógio da camada): `double` se veio a menos de `windowS` do anterior. */
  tap(now: number): "single" | "double";
};

export function createDoubleTap(windowS: number = DOUBLE_TAP_S): DoubleTap {
  let last = -Infinity;
  return {
    tap(now) {
      const double = now - last < windowS;
      last = double ? -Infinity : now;
      return double ? "double" : "single";
    },
  };
}

/** Quanto tempo parado diante da placa até virar gravura (s). */
export const GAZE_SECONDS = 2;
/** Quanto o olhar pode andar por quadro e ainda contar como parado (m e rad). */
export const STILL_MOVE = 0.003;
export const STILL_TURN = 0.004;

export type Gaze = {
  /** Um quadro. Devolve `true` enquanto a gravura deve estar ligada (depois de `GAZE_SECONDS` parado, olhando para a placa). */
  update(dt: number, looking: boolean, moved: number, turned: number): boolean;
  reset(): void;
};

export function createGaze(seconds: number = GAZE_SECONDS): Gaze {
  let held = 0;
  return {
    update(dt, looking, moved, turned) {
      if (!looking || moved > STILL_MOVE || turned > STILL_TURN) {
        held = 0;
        return false;
      }
      held += dt;
      return held >= seconds;
    },
    reset() {
      held = 0;
    },
  };
}

/** `cos` do ângulo entre a direção do olhar e a da placa, e a distância no chão, para "estar diante dela". */
export const GAZE_COS = 0.9;
export const GAZE_REACH = 1.8;

/** Flags e chaves do save desta camada (prefixo `antessala:`). */
export const FLAGS = {
  celular: "antessala:celular",
  regou: "antessala:regou",
  cartaoUsado: "antessala:leitor",
  verso: "antessala:shape-verso",
} as const;

export const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
