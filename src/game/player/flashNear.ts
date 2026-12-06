import type { Box2 } from "../world/collision";

/**
 * A lanterna de perto (T6, achado do T5d): a 5 cm de uma parede a luz física da lanterna estoura em branco. A distância
 * ao que está à frente sai sem raio na cena: a parede ou o móvel pelas caixas de colisão 2D da camada (o raio no plano
 * XZ) e o chão pela inclinação do olhar (o olho a `eyeY` m). Abaixo de `NEAR` a intensidade cai com o quadrado da
 * distância, até o piso `FLOOR` (nunca apaga).
 */
export const FLASH_NEAR = { near: 0.7, floor: 0.12, far: 8 } as const;

/** Distância (m) ao longo do olhar até a primeira caixa ou o chão (até `far`). `yaw` 0 olha para −z. */
export function flashDistance(x: number, z: number, eyeY: number, yaw: number, pitch: number, boxes: readonly Box2[]): number {
  const cp = Math.cos(pitch);
  const dx = -Math.sin(yaw) * cp;
  const dz = -Math.cos(yaw) * cp;
  const dy = Math.sin(pitch);
  let best: number = FLASH_NEAR.far;
  if (dy < -1e-4) best = Math.min(best, eyeY / -dy);
  for (const b of boxes) {
    // raio contra a caixa (slab), só no plano: t em metros ao longo do olhar 3D (dx, dz já levam o cos da inclinação)
    let t0 = 0;
    let t1 = best;
    for (const [o, d, lo, hi] of [
      [x, dx, b.minX, b.maxX],
      [z, dz, b.minZ, b.maxZ],
    ] as const) {
      if (Math.abs(d) < 1e-9) {
        if (o < lo || o > hi) {
          t0 = Infinity;
          break;
        }
        continue;
      }
      let a = (lo - o) / d;
      let c = (hi - o) / d;
      if (a > c) [a, c] = [c, a];
      t0 = Math.max(t0, a);
      t1 = Math.min(t1, c);
    }
    if (t0 <= t1 && t0 < best) best = t0;
  }
  return best;
}

/** O fator da intensidade para a distância `d`. */
export function flashNearFactor(d: number): number {
  if (!(d < FLASH_NEAR.near)) return 1;
  return Math.max(FLASH_NEAR.floor, (d / FLASH_NEAR.near) ** 2);
}
