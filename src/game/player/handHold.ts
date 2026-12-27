/**
 * Empunhaduras da mão esquerda (M4), em conta pura: o rig (`hands.ts`) aplica os ângulos aos ossos.
 *
 * Cada dedo da esquerda dobra num plano (x constante): a base fica em (y, z) no espaço da mão, o dedo sai para −z e
 * cada junta gira para a palma (−y). A direção da falange k é (−sen θk, −cos θk), com θk a soma das dobras até ela.
 *
 * - Caneca: os dedos contornam o corpo (cilindro de eixo x): a solução procura as dobras em que a falange do meio e a
 *   da ponta encostam na louça sem entrar (a pele a ~1 mm dela) e a da base desce sem atravessar.
 * - Teclado: cada dedo com o próprio jeito (o indicador mais esticado, o mindinho mais fechado) e as pontas pousadas
 *   no plano das teclas; a polpa encosta, nada passa para baixo dele.
 */

export type FingerChain = {
  /** Base (junta do nó) no plano do dedo: y, z. */
  base: readonly [number, number];
  /** Comprimento de cada falange (no espaço da mão). */
  lengths: readonly number[];
  /** Raio da pele na base e na ponta do dedo. */
  r0: number;
  r1: number;
};

/** Pontos da linha central do dedo (y, z) com o raio da pele em cada um, `per` amostras por falange. */
export function fingerSamples(f: FingerChain, bends: readonly number[], per = 6): { y: number; z: number; r: number; seg: number }[] {
  const out: { y: number; z: number; r: number; seg: number }[] = [];
  let [y, z] = f.base;
  let th = 0;
  const total = f.lengths.reduce((a, b) => a + b, 0);
  let run = 0;
  f.lengths.forEach((l, k) => {
    th += bends[k];
    const dy = -Math.sin(th);
    const dz = -Math.cos(th);
    for (let i = k === 0 ? 0 : 1; i <= per; i++) {
      const t = i / per;
      const at = run + l * t;
      out.push({ y: y + dy * l * t, z: z + dz * l * t, r: f.r0 + ((f.r1 - f.r0) * at) / total, seg: k });
    }
    y += dy * l;
    z += dz * l;
    run += l;
  });
  return out;
}

/** Ponta do dedo (fim da última falange). */
export function fingerTip(f: FingerChain, bends: readonly number[]): [number, number] {
  const s = fingerSamples(f, bends, 1);
  const last = s[s.length - 1];
  return [last.y, last.z];
}

export type Cylinder = { y: number; z: number; r: number };

/** Folga entre a pele e a louça (m). */
export const MUG_GAP = 0.0008;
const BEND_MAX = [1.45, 1.75, 1.3] as const;

/** Custo da pegada: entrar na caneca pesa muito; a falange do meio e a da ponta querem encostar. */
function wrapCost(f: FingerChain, bends: readonly number[], c: Cylinder): number {
  let cost = 0;
  for (const s of fingerSamples(f, bends)) {
    const gap = Math.hypot(s.y - c.y, s.z - c.z) - c.r - s.r - MUG_GAP;
    if (gap < 0) cost += 1e4 * gap * gap + 1e-3;
    else if (s.seg > 0) cost += gap * gap * (s.seg === 2 ? 2 : 1);
    else cost += 0.15 * gap * gap;
  }
  // as juntas não dobram ao contrário nem no máximo à toa
  for (let k = 0; k < bends.length; k++) cost += 1e-6 * bends[k] * bends[k];
  return cost;
}

/** Dobras que contornam o cilindro sem entrar nele (busca em grade e refino). */
export function solveWrap(f: FingerChain, c: Cylinder): number[] {
  let best = [0.3, 0.6, 0.4];
  let bestCost = Infinity;
  const step = 0.07;
  for (let a = 0; a <= BEND_MAX[0]; a += step)
    for (let b = 0; b <= BEND_MAX[1]; b += step)
      for (let d = 0; d <= BEND_MAX[2]; d += step) {
        const k = wrapCost(f, [a, b, d], c);
        if (k < bestCost) {
          bestCost = k;
          best = [a, b, d];
        }
      }
  for (let h = step / 2; h > 0.002; h /= 2)
    for (let it = 0; it < 6; it++)
      for (let j = 0; j < 3; j++)
        for (const sgn of [-1, 1]) {
          const t = [...best];
          t[j] = Math.min(BEND_MAX[j], Math.max(0, t[j] + sgn * h));
          const k = wrapCost(f, t, c);
          if (k < bestCost) {
            bestCost = k;
            best = t;
          }
        }
  return best;
}

/** Folga mínima entre o dedo e o cilindro (m; negativa = atravessa). */
export function wrapClearance(f: FingerChain, bends: readonly number[], c: Cylinder): number {
  let min = Infinity;
  for (const s of fingerSamples(f, bends, 12)) min = Math.min(min, Math.hypot(s.y - c.y, s.z - c.z) - c.r - s.r);
  return min;
}

/** Jeito de cada dedo no teclado (proporção entre as juntas): o indicador mais esticado, o mindinho mais fechado. */
export const KEY_SHAPE = [
  [0.32, 0.5, 0.3],
  [0.3, 0.62, 0.36],
  [0.3, 0.7, 0.4],
  [0.26, 0.8, 0.46],
] as const;

/**
 * Dobras de um dedo para a polpa da ponta pousar no plano `y = plane` (o fundo da pele na ponta toca o plano),
 * mantendo o jeito do dedo. Devolve também quanto o ponto mais baixo do dedo fica acima do plano (≥ 0: não entra).
 */
export function solveKey(f: FingerChain, shape: readonly number[], plane: number): { bends: number[]; lowest: number } {
  const low = (k: number) => {
    let m = Infinity;
    for (const s of fingerSamples(f, shape.map((b) => b * k), 10)) m = Math.min(m, s.y - s.r);
    return m;
  };
  let lo = 0;
  let hi = 3.2;
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2;
    if (low(mid) > plane) lo = mid;
    else hi = mid;
  }
  const bends = shape.map((b) => b * hi);
  return { bends, lowest: low(hi) - plane };
}
