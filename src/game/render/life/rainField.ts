/**
 * Onde cai a chuva lá fora (F1): caixas de queda com densidade e o quanto cada uma é vista acesa (`lit`), menos as caixas
 * cobertas (o beiral da varanda, o prédio). Puro: devolve um fio por gota (x, z, fase de queda, velocidade, luz), em ordem
 * embaralhada para que o nível médio desenhe só o começo do arranjo e ainda cubra tudo.
 */

export type Box3 = { min: readonly [number, number, number]; max: readonly [number, number, number] };
export type RainRegion = Box3 & {
  /** Fios por metro cúbico. */
  density: number;
  /** Luz de onde se vê a gota (0..1): perto da janela e do beiral a chuva acende; longe some no escuro. */
  lit: number;
  /** Ponto de onde a luz vem (a luz cai com a distância a ele). Ausente = luz por igual. */
  glow?: readonly [number, number, number];
};

/** x, z, fase (0..1 da altura da queda), velocidade (m/s), luz: 5 números por fio. A altura da queda é do shader. */
export const RAIN_STRIDE = 5;
export const RAIN_SPEED: readonly [number, number] = [6.5, 9];

function mulberry(seed: number) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const inside = (b: Box3, x: number, z: number) => x >= b.min[0] && x <= b.max[0] && z >= b.min[2] && z <= b.max[2];

export function rainField(regions: readonly RainRegion[], covered: readonly Box3[], seed: number, cap = 4000): Float32Array {
  const r = mulberry(seed);
  const out: number[] = [];
  for (const g of regions) {
    const sx = g.max[0] - g.min[0];
    const sy = g.max[1] - g.min[1];
    const sz = g.max[2] - g.min[2];
    const n = Math.round(sx * sy * sz * g.density);
    for (let i = 0; i < n; i++) {
      const x = g.min[0] + r() * sx;
      const z = g.min[2] + r() * sz;
      if (covered.some((c) => inside(c, x, z))) continue;
      const y = r();
      const speed = RAIN_SPEED[0] + r() * (RAIN_SPEED[1] - RAIN_SPEED[0]);
      let lit = g.lit;
      if (g.glow) {
        const d2 = (x - g.glow[0]) ** 2 + ((g.min[1] + g.max[1]) / 2 - g.glow[1]) ** 2 + (z - g.glow[2]) ** 2;
        lit = g.lit / (1 + d2 * 0.35);
      }
      out.push(x, z, y, speed, lit * (0.6 + r() * 0.4));
    }
  }
  // embaralha por fio (Fisher–Yates) e corta no teto
  const count = out.length / RAIN_STRIDE;
  const order = Array.from({ length: count }, (_, i) => i);
  for (let i = count - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const keep = Math.min(count, cap);
  const res = new Float32Array(keep * RAIN_STRIDE);
  for (let k = 0; k < keep; k++) res.set(out.slice(order[k] * RAIN_STRIDE, order[k] * RAIN_STRIDE + RAIN_STRIDE), k * RAIN_STRIDE);
  return res;
}
