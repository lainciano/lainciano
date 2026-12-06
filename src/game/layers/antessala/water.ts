import type * as THREE from "three";
import type { HdKit } from "../../render/hdKit";
import { mulberry, type Draw } from "../../render/paint";
import { COPA } from "./annex";
import { ROOM } from "./places";

/**
 * A água que sobe dentro da portaria (prova do T2 para a abertura do prólogo, spec do episódio §4 e roteiro "Prólogo"):
 * um plano escuro e transparente sobre o piso da portaria e da copa, com a ondulação num mapa normal que desliza (custo
 * de uma textura, sem simulação) e o nível por `setLevel(0…1)`, de 0 (piso) a 0,6 m (o joelho). Só na alta
 * fidelidade; o brilho vem da lanterna e da lâmpada (o material é liso e quase metálico na luz rasante).
 */

export const WATER_MAX = 0.6;

/** Ondulação miúda: anéis e riscos de vento, em altura; o mapa normal é a derivada dela. */
export const drawRipples: Draw = (g, w, h) => {
  const r = mulberry(0xa6a);
  const height = new Float32Array(w * h);
  for (let k = 0; k < 90; k++) {
    const cx = r() * w;
    const cy = r() * h;
    const rad = 4 + r() * 40;
    const amp = 0.3 + r() * 0.7;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        let dx = Math.abs(x - cx);
        let dy = Math.abs(y - cy);
        dx = Math.min(dx, w - dx);
        dy = Math.min(dy, h - dy);
        const d = Math.hypot(dx, dy);
        if (d < rad * 2) height[y * w + x] += Math.cos((d / rad) * Math.PI) * amp * (1 - d / (rad * 2));
      }
  }
  const img = g.createImageData(w, h);
  const at = (x: number, y: number) => height[((y + h) % h) * w + ((x + w) % w)];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const nx = (at(x - 1, y) - at(x + 1, y)) * 0.6;
      const ny = (at(x, y - 1) - at(x, y + 1)) * 0.6;
      const l = Math.hypot(nx, ny, 1);
      img.data.set([((nx / l) * 0.5 + 0.5) * 255, ((ny / l) * 0.5 + 0.5) * 255, ((1 / l) * 0.5 + 0.5) * 255, 255], (y * w + x) * 4);
    }
  g.putImageData(img, 0, 0);
};

export type Water = { mesh: THREE.Mesh; setLevel(level: number): void; update(t: number): void };

export function buildWater(T: typeof THREE, kit: HdKit, own: { <R extends { dispose(): void }>(r: R): R }): Water {
  const normal = kit.paint("agua:ondas", drawRipples, 256, "data");
  normal.repeat.set(3, 3);
  const mat = kit.surface("agua", { color: 0x0c1410, roughness: 0.06, metalness: 0.4, normalMap: normal, transparent: true, opacity: 0.82, baked: false });
  const w = COPA.maxX - ROOM.minX;
  const d = ROOM.maxZ - ROOM.minZ;
  const geo = own(new T.PlaneGeometry(w, d, 1, 1).rotateX(-Math.PI / 2));
  const mesh = new T.Mesh(geo, mat);
  mesh.name = "agua";
  mesh.position.set((ROOM.minX + COPA.maxX) / 2, 0.01, (ROOM.minZ + ROOM.maxZ) / 2);
  mesh.renderOrder = 2;
  mesh.receiveShadow = true;
  return {
    mesh,
    setLevel(level) {
      const k = Math.min(1, Math.max(0, level));
      mesh.visible = k > 0;
      mesh.position.y = 0.01 + k * WATER_MAX;
    },
    update(t) {
      normal.offset.set(t * 0.012, t * 0.007);
    },
  };
}
