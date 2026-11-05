import type * as THREE from "three";
import type { Maker } from "../../../render/kit";
import { mergeGeometries, type MergePart } from "../../../render/slab";
import { roundedBox, type RoundedBoxOptions } from "../../../render/rounded";
import { BLANKET, drawCrochet, drawLeather } from "./sofa.textures";
import { livingWood } from "./living";

/**
 * Sofá de courino marrom rachado com a manta de crochê (B12), em código. Estrutura de madeira escura aparente (quatro pés
 * troncônicos e a base entre eles, que aparece nas frestas entre as almofadas), braços e encosto de courino, duas almofadas
 * de assento cheias (a de cima incha 3 cm) e duas de encosto inclinadas para trás. A manta de crochê foi jogada sobre o
 * lado direito: sobe pelo topo do encosto, desce pela frente das almofadas, cobre o assento e cai pela beirada, com dobras.
 *
 * Quadro local: origem no centro da pegada, no chão; +y para cima; a FRENTE (onde se senta) = +z; +x à direita de quem se
 * senta. 172 × 80 cm de pegada, ~90 cm de altura, assento a ~48 cm. Estático (vai para o lote). A manta é uma folha dupla
 * face com alfa nas pontas (conchinhas), uma malha própria; ela fica no `root` com o nome `manta`.
 */

export const SOFA_DIM = {
  w: 1.72,
  d: 0.8,
  legH: 0.1,
  /** Braços: largura, altura do topo. */
  armW: 0.16,
  armTop: 0.62,
  /** Encosto (o corpo atrás das almofadas): espessura e altura do topo. */
  backT: 0.22,
  backTop: 0.8,
  /** Almofada de assento: largura, profundidade, altura, fundo (z do fundo), inchaço. */
  seat: { w: 0.695, d: 0.56, h: 0.17, zBack: -0.16, puff: 0.03, y0: 0.3 },
  /** Almofada de encosto: centro, tamanho e inclinação (rad, topo para trás). */
  back: { w: 0.695, h: 0.42, d: 0.16, cy: 0.68, cz: -0.11, lean: -0.2 },
} as const;

/** Centro em x das duas almofadas (a de x negativo é a da esquerda de quem senta). */
export const CUSHION_X = [-0.3525, 0.3525] as const;

/** Altura do topo do assento em (x, z) (a bossa da almofada de cima), para a manta se apoiar e para o teste. */
export function seatTopY(x: number, z: number): number {
  const s = SOFA_DIM.seat;
  const cx = x < 0 ? CUSHION_X[0] : CUSHION_X[1];
  const zc = s.zBack + s.d / 2;
  const fx = Math.max(0, 1 - ((x - cx) / (s.w / 2)) ** 2);
  const fz = Math.max(0, 1 - ((z - zc) / (s.d / 2)) ** 2);
  return s.y0 + s.h + s.puff * fx * fz;
}

/* ------------------------------------------------------------------ a manta */

/** Linha da manta no plano (z, y), do topo do encosto até a ponta que cai pela frente do assento. */
export const BLANKET_PROFILE: readonly [number, number][] = [
  [-0.17, 0.918],
  [-0.12, 0.925],
  [-0.075, 0.918],
  [-0.04, 0.895],
  [-0.031, 0.8],
  [-0.011, 0.7],
  [0.011, 0.61],
  [0.034, 0.535],
  [0.07, 0.52],
  [0.14, 0.53],
  [0.22, 0.525],
  [0.28, 0.515],
  [0.36, 0.5],
  [0.405, 0.484],
  [0.427, 0.43],
  [0.436, 0.36],
  [0.44, 0.29],
];
export const BLANKET_COLS = 9;
/** Centro em x da manta, e quanto o fim dela anda de lado (ela não caiu reta). */
export const BLANKET_X = { center: 0.345, skew: 0.04 } as const;

/** Comprimento de arco acumulado da linha (0..1 por ponto). */
function arc(profile: readonly [number, number][]): number[] {
  const acc = [0];
  for (let i = 1; i < profile.length; i++) acc.push(acc[i - 1] + Math.hypot(profile[i][0] - profile[i - 1][0], profile[i][1] - profile[i - 1][1]));
  return acc.map((a) => a / acc[acc.length - 1]);
}

/** Posição de um ponto da manta: s (0..1 ao longo), u (0..1 pela largura). Dobras, a barriga do assento e o caimento da ponta. */
export function blanketPoint(s: number, u: number): [number, number, number] {
  const prof = BLANKET_PROFILE;
  const a = arc(prof);
  let i = 0;
  while (i < a.length - 2 && s > a[i + 1]) i++;
  const k = (s - a[i]) / Math.max(1e-9, a[i + 1] - a[i]);
  let z = prof[i][0] + (prof[i + 1][0] - prof[i][0]) * k;
  let y = prof[i][1] + (prof[i + 1][1] - prof[i][1]) * k;
  const tz = prof[i + 1][0] - prof[i][0];
  const ty = prof[i + 1][1] - prof[i][1];
  const tl = Math.hypot(tz, ty) || 1;
  // normal para fora do sofá (para cima e para a frente)
  const nz = -ty / tl;
  const ny = tz / tl;
  const w = BLANKET.w;
  const x = BLANKET_X.center + (u - 0.5) * w + BLANKET_X.skew * (s - 0.5);
  // dobras: ondas pela largura, mais fortes no meio da manta; a ponta de baixo balança mais
  const tent = Math.sin(Math.PI * Math.min(1, Math.max(0, s))) ** 0.8;
  const fold = 0.011 * Math.sin((u - 0.5) * Math.PI * 2.6 + s * 6.5) * tent + 0.006 * Math.sin(u * 11 + s * 17) * tent;
  z += nz * fold;
  y += ny * fold;
  // sobre o assento acompanha a bossa da almofada (a manta não entra nela)
  if (z > 0.02 && z < 0.42) y = Math.max(y, seatTopY(x, z) + 0.013 + Math.max(0, fold));
  // a ponta que cai não fica esticada: as pontas do canto pendem e o meio cai reto
  if (s > 0.8) {
    const edge = Math.abs(u - 0.5) * 2;
    y -= 0.03 * edge ** 2 * ((s - 0.8) / 0.2);
    z += 0.006 * edge * ((s - 0.8) / 0.2);
  }
  return [x, y, z];
}

/** Folha da manta: grade (s × u) com normais suaves e a UV 0..1 (u pela largura, v ao longo, 0 no topo do encosto). */
export function blanketGeometry(T: typeof THREE): THREE.BufferGeometry {
  const rows = BLANKET_PROFILE.length;
  const cols = BLANKET_COLS;
  const a = arc(BLANKET_PROFILE);
  const pos: number[] = [];
  const uvs: number[] = [];
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const u = i / (cols - 1);
      const p = blanketPoint(a[j], u);
      pos.push(p[0], p[1], p[2]);
      uvs.push(u, 1 - a[j]);
    }
  }
  const idx: number[] = [];
  for (let j = 0; j < rows - 1; j++) {
    for (let i = 0; i < cols - 1; i++) {
      const v00 = j * cols + i;
      const v10 = v00 + 1;
      const v01 = v00 + cols;
      const v11 = v01 + 1;
      // a normal da frente da folha aponta para fora do sofá (para cima no topo, para a frente na descida)
      idx.push(v00, v11, v10, v00, v01, v11);
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new T.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/* ------------------------------------------------------------------ o sofá */

export type SofaParts = { root: THREE.Group; frame: THREE.Mesh; leather: THREE.Mesh; blanket: THREE.Mesh };

export function buildSofa(m: Maker): SofaParts {
  const { T, kit } = m;
  const root = new T.Group();
  root.name = "sofa";
  const D = SOFA_DIM;
  const leather = kit.phong({ map: m.tex("sofa-courino", drawLeather, 256), shininess: 28, specular: 0x2c1e14 });
  const wood = livingWood(m);

  const skin: Pick<RoundedBoxOptions, "uv"> = { uv: { mode: "world", tile: 0.8 } };
  const L: MergePart[] = [];
  const W: MergePart[] = [];
  const put = (list: MergePart[], o: RoundedBoxOptions, x: number, y: number, z: number, rx = 0, offset: [number, number] = [0, 0]) => {
    const geo = roundedBox(T, { ...o, uv: o.uv?.mode === "world" ? { ...o.uv, offset } : o.uv });
    list.push({ geo, matrix: new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, 0, 0)), new T.Vector3(1, 1, 1)) });
  };
  const innerW = D.w - 2 * D.armW;
  const half = D.w / 2;

  // estrutura de madeira (a base entre os braços, que se vê nas frestas e por baixo das almofadas)
  put(W, { w: innerW, h: D.seat.y0 - D.legH, d: D.d - 0.04, r: 0.012, maxCell: 0.7, open: { bottom: true, back: true }, uv: { mode: "world", tile: 0.5 } }, 0, (D.legH + D.seat.y0) / 2, 0.0);
  // courino: braços (do pé ao topo, o alto arredondado), corpo do encosto
  const armH = D.armTop - D.legH;
  for (const s of [-1, 1]) put(L, { w: D.armW, h: armH, d: D.d - D.backT + 0.0, r: 0.06, maxCell: 0.6, open: { bottom: true }, ...skin }, s * (half - D.armW / 2), D.legH + armH / 2, D.backT / 2 - 0.0, 0, [s * 0.3, 0.2]);
  const backH = D.backTop - D.legH;
  put(L, { w: innerW, h: backH, d: D.backT, r: 0.05, maxCell: 0.6, open: { bottom: true, front: false }, ...skin }, 0, D.legH + backH / 2, -D.d / 2 + D.backT / 2, 0, [0.1, 0.5]);
  // almofadas de assento (bojudas) e de encosto (inclinadas)
  CUSHION_X.forEach((cx, i) => {
    put(L, { w: D.seat.w, h: D.seat.h, d: D.seat.d, r: 0.045, puff: D.seat.puff, maxCell: 0.3, open: { bottom: true }, ...skin }, cx, D.seat.y0 + D.seat.h / 2, D.seat.zBack + D.seat.d / 2, 0, [i * 0.45, i * 0.2 + 0.1]);
    put(L, { w: D.back.w, h: D.back.h, d: D.back.d, r: 0.045, maxCell: 0.3, open: { bottom: true }, ...skin }, cx, D.back.cy, D.back.cz, D.back.lean, [i * 0.4 + 0.05, 0.6]);
  });
  const leatherGeo = m.own(mergeGeometries(T, L));
  for (const p of L) p.geo.dispose();
  const leatherMesh = m.mesh(leatherGeo, leather, root, 0, 0, 0, { name: "sofa-courino" });

  // pés: troncos de seis lados que abrem um pouco para fora, nos quatro cantos
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const geo = new T.CylinderGeometry(0.03, 0.019, D.legH + 0.02, 6, 1, true);
      const q = new T.Quaternion().setFromEuler(new T.Euler(-sz * 0.1, 0, sx * 0.1));
      W.push({ geo, matrix: new T.Matrix4().compose(new T.Vector3(sx * (half - 0.07), (D.legH + 0.02) / 2 - 0.002, sz * (D.d / 2 - 0.07)), q, new T.Vector3(1, 1, 1)) });
    }
  }
  const frameGeo = m.own(mergeGeometries(T, W));
  for (const p of W) p.geo.dispose();
  const frame = m.mesh(frameGeo, wood, root, 0, 0, 0, { name: "sofa-estrutura" });

  // manta: folha dupla face com alfa nas conchinhas
  const blanketMat = kit.phong({ map: m.tex("manta-croche", drawCrochet, 256), alphaTest: 0.5, side: T.DoubleSide, shininess: 3, specular: 0x000000 });
  const blanket = m.mesh(blanketGeometry(T), blanketMat, root, 0, 0, 0, { name: "manta", cast: false });
  return { root, frame, leather: leatherMesh, blanket };
}
