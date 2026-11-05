import type * as THREE from "three";
import type { Maker } from "../../../render/kit";
import { chamferBox } from "../../../render/shapes";
import { TYPEWRITER_PAGE } from "../texts";
import { atlasCell, createAssembly, type Cell } from "./assemble";
import { bentSheet, repaintTexture } from "./sheet";
import { BODY_ATLAS, BODY_CELL, drawKeyAtlas, drawTypedPage, drawTypewriterAtlas, KEY_ATLAS, KEY_CELL, PAPER_PLAIN } from "./typewriter.textures";

/**
 * Máquina de escrever portátil do balcão (B10), em código: esmalte bronze craquelado, cromado picado, rolo de borracha
 * com os dois botões, a barra que segura a folha, a alavanca do carro, a barra de espaço e 44 teclas redondas de
 * baquelite em quatro fileiras escalonadas, numa rampa que sobe para o fundo. Da frente (teclado) vê-se a folha saindo
 * do rolo, inclinada para trás, com a frase datilografada pegando a luz da lâmpada.
 *
 * Três chamadas de desenho: o corpo (uma malha com um atlas de 4 células), as teclas (um `InstancedMesh`: cada tecla
 * tem a matriz dela e afunda com `pressKey`) e a folha (a textura é trocável com `setPage`: o conteúdo muda de visita
 * para visita e o redesenho só acontece quando ele muda).
 *
 * Quadro local: origem no centro da base, +y para cima, FRENTE (o teclado, de onde se escreve) = +z, +x à direita de
 * quem escreve. 34 × 30 cm de base e 17 cm de altura com a folha. O grupo é `dynamic` (a B16 o torna interativo).
 */

export const TYPEWRITER = {
  /** Base: largura (x) e profundidade (z), em metros. */
  w: 0.322,
  d: 0.292,
  footH: 0.008,
  shellTop: 0.052,
  /** O rolo: centro (z, y), raio e comprimento. */
  platen: { z: -0.062, y: 0.12, r: 0.0165, len: 0.3 },
  /** Teclas: passo, raio do topo, altura e a rampa em que ficam. */
  key: { pitch: 0.0195, rowGap: 0.0215, rTop: 0.0066, rBase: 0.0044, h: 0.0105, z0: 0.085 },
  /** A rampa do teclado: y do topo na altura z. */
  bed: { y0: 0.054, slope: 0.326 },
  /** A folha: largura, espessura e comprimento da parte reta. */
  paper: { w: 0.21, t: 0.00045, straight: 0.15 },
} as const;

/** Altura da rampa do teclado em z. */
export const bedY = (z: number): number => TYPEWRITER.bed.y0 + (TYPEWRITER.key.z0 - z) * TYPEWRITER.bed.slope;

export const KEY_ROWS = 4;
export const KEYS_PER_ROW = 11;

export type KeyPlace = { x: number; y: number; z: number; row: number; col: number };

/**
 * Posição das 44 teclas (4 fileiras de 11, a fileira 0 é a mais perto de quem escreve). Cada fileira começa mais à direita
 * que a de trás (escalonadas como num teclado de verdade) e o conjunto é centrado em x. `y` é onde a base da tecla
 * encontra a rampa. Lógica pura: o teste prova que nenhuma se sobrepõe em XZ.
 */
export function typewriterKeys(): KeyPlace[] {
  const { pitch, rowGap, z0 } = TYPEWRITER.key;
  // deslocamento da primeira tecla de cada fileira, em passos (de frente para trás): o de trás sai mais à esquerda
  const offsets = [1.25, 0.5, 0.25, 0];
  const lo = Math.min(...offsets);
  const hi = Math.max(...offsets) + (KEYS_PER_ROW - 1);
  const mid = (lo + hi) / 2;
  const out: KeyPlace[] = [];
  for (let row = 0; row < KEY_ROWS; row++) {
    const z = z0 - row * rowGap;
    for (let col = 0; col < KEYS_PER_ROW; col++) out.push({ x: (offsets[row] + col - mid) * pitch, y: bedY(z), z, row, col });
  }
  return out;
}

/** Geometria de uma tecla: tronco de 8 lados (haste estreita embaixo, topo largo), com o disco do topo inscrito na célula. */
export function keyGeometry(T: typeof THREE): THREE.BufferGeometry {
  const { rTop, rBase, h } = TYPEWRITER.key;
  const sides = 8;
  const top = atlasCell(KEY_ATLAS.cols, KEY_ATLAS.rows, KEY_CELL.top, 0.01);
  const side = atlasCell(KEY_ATLAS.cols, KEY_ATLAS.rows, KEY_CELL.side, 0.01);
  const pos: number[] = [];
  const nor: number[] = [];
  const uvs: number[] = [];
  const idx: number[] = [];
  const slope = (rTop - rBase) / h;
  const ring = (r: number, y: number, v: number, i: number) => {
    const a = (i / sides) * Math.PI * 2;
    const nl = Math.hypot(1, slope);
    pos.push(Math.cos(a) * r, y, Math.sin(a) * r);
    nor.push(Math.cos(a) / nl, -slope / nl, Math.sin(a) / nl);
    uvs.push(side.u0 + (i / sides) * (side.u1 - side.u0), side.v0 + v * (side.v1 - side.v0));
  };
  for (let i = 0; i <= sides; i++) ring(rBase, 0, 0, i);
  for (let i = 0; i <= sides; i++) ring(rTop, h, 1, i);
  for (let i = 0; i < sides; i++) idx.push(i, sides + 1 + i + 1, i + 1, i, sides + 1 + i, sides + 1 + i + 1);
  // topo: leque com o centro no meio da célula e o disco inscrito
  const cu = (top.u0 + top.u1) / 2;
  const cv = (top.v0 + top.v1) / 2;
  const c = pos.length / 3;
  pos.push(0, h, 0);
  nor.push(0, 1, 0);
  uvs.push(cu, cv);
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2;
    pos.push(Math.cos(a) * rTop, h, Math.sin(a) * rTop);
    nor.push(0, 1, 0);
    uvs.push(cu + Math.cos(a) * 0.5 * (top.u1 - top.u0), cv + Math.sin(a) * 0.5 * (top.v1 - top.v0));
  }
  for (let i = 0; i < sides; i++) idx.push(c, c + 1 + ((i + 1) % sides), c + 1 + i);
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute("normal", new T.Float32BufferAttribute(nor, 3));
  geo.setAttribute("uv", new T.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/** Perfil (z, y) da folha: o arco no rolo, de baixo para a saída, e a reta que sobe inclinada para trás. */
export function paperProfile(): [number, number][] {
  const { platen, paper } = TYPEWRITER;
  const R = platen.r + paper.t / 2 + 0.0005;
  const from = (-70 * Math.PI) / 180;
  const to = (17 * Math.PI) / 180;
  const pts: [number, number][] = [];
  const n = 5;
  for (let i = 0; i <= n; i++) {
    const a = from + ((to - from) * i) / n;
    pts.push([platen.z + R * Math.cos(a), platen.y + R * Math.sin(a)]);
  }
  const dz = -Math.sin(to);
  const dy = Math.cos(to);
  const last = pts[pts.length - 1];
  pts.push([last[0] + dz * paper.straight, last[1] + dy * paper.straight]);
  return pts;
}

export type TypewriterParts = {
  root: THREE.Group;
  body: THREE.Mesh;
  keys: THREE.InstancedMesh;
  paper: THREE.Mesh;
  /** Textura da folha e o redesenho (uma vez por mudança de conteúdo). */
  page: { texture: THREE.CanvasTexture; set(lines: readonly string[]): void };
  /** Afunda a tecla `i` (0..43) `depth` (0 a 1: 0 solta, 1 até o fim do curso de 4 mm). */
  pressKey(i: number, depth: number): void;
  /** Quadro de cada tecla (a mesma ordem de `typewriterKeys()`). */
  places: KeyPlace[];
};

export function buildTypewriter(m: Maker, lines: readonly string[] = TYPEWRITER_PAGE): TypewriterParts {
  const { T, kit } = m;
  const root = new T.Group();
  root.name = "maquina-de-escrever";
  root.userData.dynamic = true;
  const { w, d, footH, shellTop, platen } = TYPEWRITER;
  const cell = (i: number): Cell => atlasCell(BODY_ATLAS.cols, BODY_ATLAS.rows, i);
  const A = createAssembly(T);
  const box = (bw: number, bh: number, bd: number, c: number, x: number, y: number, z: number, chamfer: number, o: { rx?: number; ry?: number; rz?: number } = {}) =>
    A.add(chamferBox(T, bw, bh, bd, { chamfer, seg: 1, uv: { mode: "face" } }), cell(c), { x, y, z, ...o });
  const cylinder = (rt: number, rb: number, len: number, sides: number, c: number, x: number, y: number, z: number, o: { rx?: number; ry?: number; rz?: number } = {}) =>
    A.add(new T.CylinderGeometry(rt, rb, len, sides, 1, false), cell(c), { x, y, z, ...o });

  // pés de borracha
  for (const [x, z] of [
    [-0.135, -0.115],
    [0.135, -0.115],
    [-0.135, 0.115],
    [0.135, 0.115],
  ] as const)
    A.add(new T.CylinderGeometry(0.012, 0.012, footH + 0.002, 5, 1, true), cell(BODY_CELL.rubber), { x, y: (footH + 0.002) / 2 - 0.001, z });
  // casco de baixo e rampa do teclado
  const shellH = shellTop - footH;
  box(w, shellH, d, BODY_CELL.enamel, 0, footH + shellH / 2, 0, 0.007);
  const slope = Math.atan(TYPEWRITER.bed.slope);
  const bedLen = 0.16 / Math.cos(slope);
  const bedZ = 0.05;
  box(w - 0.026, 0.014, bedLen, BODY_CELL.enamel, 0, bedY(bedZ) - 0.007 * Math.cos(slope), bedZ, 0.003, { rx: slope });
  // caixa do carro e da fita, atrás, mais alta
  const rearD = 0.116;
  box(w - 0.02, 0.06, rearD, BODY_CELL.enamel, 0, 0.076, -0.088, 0.008);
  // frestas da cesta dos tipos na frente da caixa do carro
  for (const x of [-0.07, 0, 0.07]) box(0.05, 0.007, 0.003, BODY_CELL.dark, x, 0.074, -0.088 + rearD / 2 + 0.0004, 0.0008);
  // tampas dos carretéis da fita
  for (const x of [-0.095, 0.095]) cylinder(0.02, 0.021, 0.008, 10, BODY_CELL.chrome, x, 0.1095, -0.115);
  // plaquinha cromada na frente
  box(0.07, 0.012, 0.004, BODY_CELL.chrome, 0, 0.032, d / 2 + 0.0005, 0.0012);
  // barra de espaço
  box(0.15, 0.009, 0.014, BODY_CELL.chrome, 0, shellTop + 0.0055, 0.118, 0.0025);
  // rolo, botões e cubos
  cylinder(platen.r, platen.r, platen.len, 10, BODY_CELL.rubber, 0, platen.y, platen.z, { rz: Math.PI / 2 });
  for (const s of [-1, 1]) {
    cylinder(0.019, 0.019, 0.016, 10, BODY_CELL.rubber, s * (platen.len / 2 + 0.008), platen.y, platen.z, { rz: Math.PI / 2 });
    cylinder(0.008, 0.008, 0.01, 8, BODY_CELL.chrome, s * (platen.len / 2 + 0.019), platen.y, platen.z, { rz: Math.PI / 2 });
  }
  // alavanca do carro (à esquerda): barra inclinada e a ponta de borracha
  const hubX = platen.len / 2 + 0.024;
  box(0.062, 0.004, 0.004, BODY_CELL.chrome, -(hubX + 0.03 * Math.cos(0.32)), platen.y + 0.03 * Math.sin(0.32), platen.z, 0.0008, { rz: -0.32 });
  cylinder(0.0055, 0.006, 0.018, 6, BODY_CELL.rubber, -(hubX + 0.062 * Math.cos(0.32)), platen.y + 0.062 * Math.sin(0.32), platen.z, { rz: Math.PI / 2 - 0.32 });
  // barra que prende a folha (cromada, encostada na frente do papel um pouco acima da saída)
  const profile = paperProfile();
  const exit = profile[profile.length - 2];
  const up = profile[profile.length - 1];
  const tz = (up[0] - exit[0]) / TYPEWRITER.paper.straight;
  const ty = (up[1] - exit[1]) / TYPEWRITER.paper.straight;
  const rod = { z: exit[0] + tz * 0.014 + ty * 0.0028, y: exit[1] + ty * 0.014 - tz * 0.0028 };
  A.add(new T.CylinderGeometry(0.0018, 0.0018, 0.27, 6, 1, false), cell(BODY_CELL.chrome), { x: 0, y: rod.y, z: rod.z, rz: Math.PI / 2 });
  for (const s of [-1, 1]) box(0.004, 0.02, 0.004, BODY_CELL.chrome, s * 0.135, rod.y - 0.009, rod.z - 0.001, 0.0006);

  const bodyMat = kit.phong({ map: m.tex("maquina-corpo", drawTypewriterAtlas, 256), shininess: 38, specular: 0x3a342a });
  const body = m.mesh(m.own(A.build()), bodyMat, root, 0, 0, 0, { name: "maquina-corpo" });

  // teclas: uma geometria, 44 instâncias (cada uma afunda sozinha)
  const places = typewriterKeys();
  const keyMat = kit.phong({ map: m.tex("maquina-teclas", drawKeyAtlas, 128), shininess: 55, specular: 0x4a4638 });
  const keys = m.own(new T.InstancedMesh(m.own(keyGeometry(T)), keyMat, places.length));
  keys.name = "maquina-teclas";
  keys.castShadow = true;
  keys.receiveShadow = true;
  keys.frustumCulled = false;
  keys.userData.dynamic = true;
  root.add(keys);
  const mat = new T.Matrix4();
  const q = new T.Quaternion();
  const one = new T.Vector3(1, 1, 1);
  const at = new T.Vector3();
  const tint = new T.Color();
  const rest = places.map((p) => p.y - 0.0012);
  const place = (i: number, y: number) => {
    keys.setMatrixAt(i, mat.compose(at.set(places[i].x, y, places[i].z), q, one));
  };
  places.forEach((_, i) => {
    place(i, rest[i]);
    // cada tecla gasta de um jeito: o creme vai do amarelo ao cinza
    const g = 0.8 + (((i * 37) % 11) / 10) * 0.2;
    keys.setColorAt(i, tint.setRGB(g, g * 0.97, g * 0.9));
  });
  keys.instanceMatrix.needsUpdate = true;
  if (keys.instanceColor) keys.instanceColor.needsUpdate = true;
  const pressKey = (i: number, depth: number) => {
    if (i < 0 || i >= places.length) return;
    place(i, rest[i] - 0.004 * Math.min(1, Math.max(0, depth)));
    keys.instanceMatrix.needsUpdate = true;
  };

  // a folha: curva no rolo e reta para cima, a frente (a escrita) virada para quem escreve
  const pageTex = m.tex("maquina-folha", drawTypedPage(lines), 256);
  const sheet = bentSheet(T, {
    profile,
    width: TYPEWRITER.paper.w,
    thickness: TYPEWRITER.paper.t,
    along: "z",
    flip: true,
    plain: PAPER_PLAIN,
  });
  const paperMat = kit.phong({ map: pageTex, shininess: 8, specular: 0x14120e });
  const paper = m.mesh(m.own(sheet), paperMat, root, 0, 0, 0, { name: "maquina-folha" });

  return { root, body, keys, paper, page: { texture: pageTex, set: (l) => repaintTexture(pageTex, drawTypedPage(l)) }, pressKey, places };
}
