import type { Leg, V3 } from "./skeleton";

/**
 * IK de dois ossos das pernas do Vigia (T1): dados a raiz, o alvo e os dois comprimentos, acha a articulação do meio
 * no plano raiz–alvo–polo, com o joelho (ou o cotovelo) sempre do lado do polo. Alvo fora do alcance estica a 99,5%
 * na direção dele. A perna traseira tem um terceiro segmento, o metatarso (jarrete → pata), que não entra na IK:
 * segue uma regra de ângulo, e o alvo da IK é o jarrete.
 */

export type IkResult = { mid: V3; end: V3; reached: boolean };

/** Para onde a articulação do meio aponta: cotovelo para trás, joelho para a frente. */
export const POLE: Record<Leg, V3> = { FL: [0, 0, -1], FR: [0, 0, -1], HL: [0, 0, 1], HR: [0, 0, 1] };

const STRETCH = 0.995;

export function solveTwoBone(root: V3, target: V3, l1: number, l2: number, pole: V3): IkResult {
  let dx = target[0] - root[0];
  let dy = target[1] - root[1];
  let dz = target[2] - root[2];
  let d = Math.hypot(dx, dy, dz);
  if (!(d > 1e-9)) {
    // alvo em cima da raiz: desce reto
    dx = 0;
    dy = -1;
    dz = 0;
    d = 0;
  } else {
    dx /= d;
    dy /= d;
    dz /= d;
  }
  const max = (l1 + l2) * STRETCH;
  const min = Math.abs(l1 - l2) + 1e-4;
  const D = Math.min(max, Math.max(min, d));
  const reached = Math.abs(D - d) < 1e-9;
  // perpendicular à direção, do lado do polo
  const k = pole[0] * dx + pole[1] * dy + pole[2] * dz;
  let px = pole[0] - dx * k;
  let py = pole[1] - dy * k;
  let pz = pole[2] - dz * k;
  let pl = Math.hypot(px, py, pz);
  if (pl < 1e-6) {
    // polo paralelo à perna: qualquer perpendicular fixa (eixo x, ou z se a perna for x)
    const ax = Math.abs(dx) < 0.9 ? [1, 0, 0] : [0, 0, 1];
    const kk = ax[0] * dx + ax[1] * dy + ax[2] * dz;
    px = ax[0] - dx * kk;
    py = ax[1] - dy * kk;
    pz = ax[2] - dz * kk;
    pl = Math.hypot(px, py, pz);
  }
  px /= pl;
  py /= pl;
  pz /= pl;
  const a = (l1 * l1 - l2 * l2 + D * D) / (2 * D);
  const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  return {
    mid: [root[0] + dx * a + px * h, root[1] + dy * a + py * h, root[2] + dz * a + pz * h],
    end: [root[0] + dx * D, root[1] + dy * D, root[2] + dz * D],
    reached,
  };
}

const REST = (12 * Math.PI) / 180;
const SWING = (55 * Math.PI) / 180;

/** Ângulo do metatarso com a vertical (para trás): 12° em apoio, até 55° no alto do balanço (`lift` 0…1). */
export function metatarsusPitch(planted: boolean, lift: number): number {
  if (planted) return REST;
  return REST + (SWING - REST) * Math.min(1, Math.max(0, lift));
}

/** Onde fica o jarrete para a pata `foot`: acima e atrás dela, a `length` de distância, inclinado `pitch`. */
export function hindTarget(foot: V3, pitch: number, length: number): V3 {
  return [foot[0], foot[1] + Math.cos(pitch) * length, foot[2] - Math.sin(pitch) * length];
}
