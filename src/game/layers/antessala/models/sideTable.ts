import type * as THREE from "three";
import type { Maker } from "../../../render/kit";
import { chamferBox } from "../../../render/shapes";
import { mergeGeometries, type MergePart } from "../../../render/slab";
import { livingWood, SIDE_TABLE_SIZE } from "./living";

/**
 * Mesinha de canto diante do sofá (B12), em código: tampo grosso com chanfro gasto, prateleira de baixo, quatro pés
 * troncônicos que abrem um pouco, travessas sob o tampo e uma gavetinha rasa na frente com puxador de pino. Madeira escura
 * envernizada (a mesma do sofá: uma chamada de desenho para as duas peças no lote). 56 × 44 cm de pegada, 47 cm de altura.
 *
 * Quadro local: origem no centro do pé, y para cima, a frente da gaveta = +z. Estático.
 */
export const SIDE_TABLE_PLAN = {
  topT: 0.03,
  shelfT: 0.02,
  shelfY: 0.15,
  /** Recuo dos pés em relação à borda do tampo. */
  inset: 0.045,
  legTop: 0.021,
  legBottom: 0.013,
  rail: { h: 0.06, t: 0.02 },
  drawer: { w: 0.3, h: 0.075, t: 0.016 },
} as const;

export type SideTableParts = { root: THREE.Group; body: THREE.Mesh };

export function buildSideTable(m: Maker): SideTableParts {
  const { T } = m;
  const root = new T.Group();
  root.name = "mesinha";
  const { w, d, h } = SIDE_TABLE_SIZE;
  const P = SIDE_TABLE_PLAN;
  const parts: MergePart[] = [];
  const at = (x: number, y: number, z: number, rx = 0, rz = 0) => new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, 0, rz)), new T.Vector3(1, 1, 1));
  const box = (bw: number, bh: number, bd: number, x: number, y: number, z: number, chamfer: number, offset: [number, number, number] = [0, 0, 0]) =>
    parts.push({ geo: chamferBox(T, bw, bh, bd, { chamfer, seg: 1, uv: { mode: "world", tile: [0.5, 0.5], offset } }), matrix: at(x, y, z) });

  // tampo (a borda gasta mostra a madeira clara por baixo do verniz: o chanfro) e prateleira
  box(w, P.topT, d, 0, h - P.topT / 2, 0, 0.007);
  box(w - 2 * P.inset + 0.02, P.shelfT, d - 2 * P.inset + 0.02, 0, P.shelfY, 0, 0.004, [0.3, 0.1, 0.2]);
  // travessas sob o tampo: as quatro
  const railY = h - P.topT - P.rail.h / 2;
  const innerW = w - 2 * P.inset;
  const innerD = d - 2 * P.inset;
  for (const s of [-1, 1]) {
    box(innerW, P.rail.h, P.rail.t, 0, railY, s * (innerD / 2), 0, [0.2, 0, s]);
    box(P.rail.t, P.rail.h, innerD, s * (innerW / 2), railY, 0, 0, [s, 0, 0.4]);
  }
  // gavetinha na frente, na travessa de baixo do tampo: a frente 1,6 cm à frente da travessa
  box(P.drawer.w, P.drawer.h, P.drawer.t, 0, railY - 0.002, innerD / 2 + P.rail.t / 2 + P.drawer.t / 2 - 0.004, 0.003, [0.5, 0.3, 0.1]);
  // puxador de pino: um cilindro curto de seis lados
  parts.push({ geo: new T.CylinderGeometry(0.009, 0.011, 0.016, 6, 1, false), matrix: at(0, railY - 0.002, innerD / 2 + P.rail.t / 2 + P.drawer.t - 0.004 + 0.008, Math.PI / 2) });
  // pés: troncos de seis lados, mais grossos no alto, abrindo 3° para fora
  const legH = h - P.topT + 0.004;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      parts.push({
        geo: new T.CylinderGeometry(P.legTop, P.legBottom, legH, 6, 1, true),
        matrix: at(sx * (w / 2 - P.inset), legH / 2 - 0.004, sz * (d / 2 - P.inset), -sz * 0.05, sx * 0.05),
      });
    }
  }
  const geo = m.own(mergeGeometries(T, parts));
  for (const p of parts) p.geo.dispose();
  const body = m.mesh(geo, livingWood(m), root, 0, 0, 0, { name: "mesinha-corpo" });
  return { root, body };
}
