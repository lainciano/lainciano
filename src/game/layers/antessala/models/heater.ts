import type * as THREE from "three";
import type { Maker } from "../../../render/kit";
import { chamferBox } from "../../../render/shapes";
import { mergeGeometries, type MergePart } from "../../../render/slab";
import { createAssembly, type Cell } from "./assemble";
import { drawCoil, drawHeaterAtlas, HEATER_CELLS } from "./heater.textures";
import { HEATER_SIZE } from "./living";

/**
 * Aquecedor elétrico antigo (B12), em código: carcaça de esmalte creme amarelado (base, costas, laterais, tampa) sobre dois
 * pés de chapa, refletor côncavo de aço atrás, três varetas incandescentes (a resistência, laranja vivo e sem luz: é o
 * brilho que a cena já assa como preenchimento quente em `HEATER_GLOW`), a grade de arame na frente (dez barras e três
 * arcos), venezianas nas laterais, a alça de arame no alto e duas rodinhas de baquelite na frente da tampa. 46 × 32 cm, 56 cm
 * de altura (62 com a alça).
 *
 * Duas chamadas de desenho: o corpo (um atlas) e a resistência (malha sem luz, `basic`). Quadro local: origem no centro do
 * pé, a frente (grade, resistência) = +z. Estático.
 */
export const HEATER_PLAN = {
  footH: 0.025,
  plinthH: 0.07,
  skin: 0.02,
  topH: 0.04,
  /** Refletor: raio de curvatura, ângulo de cada lado, centro (y, z) da curvatura. */
  reflector: { r: 0.17, span: (65 * Math.PI) / 180, segs: 6, yc: 0.31, zc: 0.035 },
  /** Varetas da resistência: alturas, raio, z. */
  rods: { y: [0.2, 0.31, 0.42] as const, r: 0.011, z: -0.05 },
  guard: { z: 0.14, y0: 0.14, y1: 0.48, bars: 10, r: 0.0028, rings: [0.16, 0.31, 0.46] as const },
} as const;

/** Faixa curva do refletor: arco côncavo para a frente (+z) com `segs` faixas e a largura `len` em x. Normais para o centro. */
export function reflectorGeometry(T: typeof THREE, len: number): THREE.BufferGeometry {
  const { r, span, segs, yc, zc } = HEATER_PLAN.reflector;
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= segs; i++) {
    const a = -span + (2 * span * i) / segs;
    const y = yc + r * Math.sin(a);
    const z = zc - r * Math.cos(a);
    for (const x of [-len / 2, len / 2]) {
      pos.push(x, y, z);
      nor.push(0, -Math.sin(a), Math.cos(a));
      uv.push(x > 0 ? 1 : 0, i / segs);
    }
  }
  for (let i = 0; i < segs; i++) {
    const a = i * 2;
    // vista de frente (+z), x para a direita e y para cima: a face olha para +z
    idx.push(a, a + 1, a + 3, a, a + 3, a + 2);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute("normal", new T.Float32BufferAttribute(nor, 3));
  geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  return geo;
}

export type HeaterParts = { root: THREE.Group; body: THREE.Mesh; coil: THREE.Mesh };

export function buildHeater(m: Maker): HeaterParts {
  const { T, kit } = m;
  const root = new T.Group();
  root.name = "aquecedor";
  const { w, d, h } = HEATER_SIZE;
  const P = HEATER_PLAN;
  const A = createAssembly(T);
  const cell = (c: keyof typeof HEATER_CELLS): Cell => HEATER_CELLS[c];
  const box = (bw: number, bh: number, bd: number, c: keyof typeof HEATER_CELLS, x: number, y: number, z: number, chamfer = 0) =>
    A.add(chamferBox(T, bw, bh, bd, { chamfer, seg: 1, uv: { mode: "face" } }), cell(c), { x, y, z });
  // pés de chapa, base, costas, laterais e tampa
  for (const s of [-1, 1]) box(0.03, P.footH, d - 0.02, "dark", s * (w / 2 - 0.05), P.footH / 2, 0);
  box(w, P.plinthH, d, "enamel", 0, P.footH + P.plinthH / 2, 0, 0.01);
  const bodyY0 = P.footH + P.plinthH;
  const bodyH = h - bodyY0 - P.topH;
  box(w, bodyH, P.skin, "enamel", 0, bodyY0 + bodyH / 2, -d / 2 + P.skin / 2);
  for (const s of [-1, 1]) box(P.skin, bodyH, d - P.skin, "louver", s * (w / 2 - P.skin / 2), bodyY0 + bodyH / 2, P.skin / 2);
  box(w, P.topH, d, "enamel", 0, h - P.topH / 2, 0, 0.012);
  // alça de carregar no alto: dois montantes e a barra (arame preto)
  for (const s of [-1, 1]) A.add(new T.CylinderGeometry(0.0055, 0.0055, 0.05, 6, 1, true), cell("dark"), { x: s * 0.1, y: h + 0.02, z: -0.02 });
  A.add(new T.CylinderGeometry(0.0065, 0.0065, 0.2 + 0.013, 6, 1, true), cell("dark"), { x: 0, y: h + 0.0425, z: -0.02, rz: Math.PI / 2 });
  // rodinhas de baquelite na frente da tampa, e a lâmpada-piloto
  for (const x of [-0.12, -0.05]) A.add(new T.CylinderGeometry(0.018, 0.018, 0.016, 6, 1, false), cell("bakelite"), { x, y: h - P.topH / 2, z: d / 2 + 0.006, rx: Math.PI / 2 });
  A.add(new T.CylinderGeometry(0.006, 0.006, 0.01, 6, 1, false), cell("steel"), { x: 0.14, y: h - P.topH / 2, z: d / 2 + 0.003, rx: Math.PI / 2 });
  // refletor
  A.add(reflectorGeometry(T, w - 2 * P.skin - 0.004), cell("steel"));
  // grade de arame (preta): barras e arcos finos de quatro lados, em frente às varetas
  const G = P.guard;
  const gh = G.y1 - G.y0;
  const gw = w - 2 * P.skin - 0.03;
  for (let i = 0; i < G.bars; i++) {
    const x = -gw / 2 + (gw * i) / (G.bars - 1);
    A.add(new T.CylinderGeometry(G.r, G.r, gh, 4, 1, true), cell("dark"), { x, y: (G.y0 + G.y1) / 2, z: G.z });
  }
  for (const y of G.rings) A.add(new T.CylinderGeometry(G.r * 1.2, G.r * 1.2, gw + 0.01, 4, 1, true), cell("dark"), { x: 0, y, z: G.z + 0.003, rz: Math.PI / 2 });
  const bodyMat = kit.phong({ map: m.tex("aquecedor-atlas", drawHeaterAtlas, 128), shininess: 20, specular: 0x24201a });
  const body = m.mesh(m.own(A.build()), bodyMat, root, 0, 0, 0, { name: "aquecedor-corpo" });

  // a resistência: varetas incandescentes (sem luz própria na cena: o brilho no ambiente já está assado)
  const rods: MergePart[] = P.rods.y.map((y) => ({
    geo: new T.CylinderGeometry(P.rods.r, P.rods.r, w - 2 * P.skin - 0.004, 8, 1, true),
    matrix: new T.Matrix4().compose(new T.Vector3(0, y, P.rods.z), new T.Quaternion().setFromEuler(new T.Euler(0, 0, Math.PI / 2)), new T.Vector3(1, 1, 1)),
  }));
  const coilGeo = m.own(mergeGeometries(T, rods));
  for (const p of rods) p.geo.dispose();
  const coilMat = kit.basic({ map: m.tex("aquecedor-resistencia", drawCoil, 64) });
  const coil = m.mesh(coilGeo, coilMat, root, 0, 0, 0, { name: "aquecedor-resistencia", cast: false, recv: false });
  return { root, body, coil };
}
