import type * as THREE from "three";
import type { Maker } from "../../../render/kit";
import { chamferBox } from "../../../render/shapes";
import { GUESTBOOK_HEAD, GUESTBOOK_ROWS } from "../texts";
import { createAssembly, atlasCell } from "./assemble";
import { drawGuestbookCover, drawGuestbookSpread, EDGE, type GuestRow } from "./guestbook.textures";
import { bentSheet, repaintTexture } from "./sheet";

/**
 * Livro de visitas aberto do balcão (B10): capa de tecido verde-musgo com desgaste, a lombada, dois blocos de folhas
 * com a curva de um livro aberto (a calha funda no meio, o arco das folhas subindo a ~3,5 cm do meio e baixando até a
 * borda, o corte das folhas empilhado de lado) e uma fita marcadora que desce pela borda da frente até o balcão.
 *
 * Duas chamadas de desenho: a capa (tábuas + lombada + fita, um atlas de uma célula só, tecido) e as folhas (uma
 * textura de 256 px com o espelho das duas páginas e o corte das folhas numa faixa de baixo; o conteúdo é trocável com
 * `setRows`: o livro muda de visita para visita e o redesenho só acontece quando ele muda).
 *
 * Quadro local: origem no centro da lombada, a base do livro em y = 0 (a 1,2 mm do balcão: o grupo pousa na altura do
 * tampo), a frente (de onde se lê) = +z, a página da esquerda em −x, a da direita em +x. 37 × 26 cm de espelho e ~1,5 cm
 * de altura.
 */

export const GUESTBOOK = {
  /** Largura de uma página (x), profundidade (z), espessura da tábua, folga da capa em volta das folhas. */
  pw: 0.185,
  pd: 0.26,
  board: 0.004,
  over: 0.007,
  /** Folga da base: a capa não encosta no tampo (nada coplanar). */
  lift: 0.0012,
} as const;

/** Altura do topo das folhas (acima da tábua) à distância `s` da lombada: calha, crista e queda até a borda. */
export const PAGE_PROFILE: readonly (readonly [number, number])[] = [
  [0, 0.0042],
  [0.012, 0.0102],
  [0.035, 0.0138],
  [0.08, 0.0132],
  [0.13, 0.0116],
  [0.185, 0.0096],
];

/** Altura do topo das folhas acima da tábua à distância `s` da lombada (interpolação do perfil). */
export function pageHeightAt(s: number): number {
  const pts = PAGE_PROFILE;
  if (s <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    if (s <= pts[i][0]) return pts[i - 1][1] + ((pts[i][1] - pts[i - 1][1]) * (s - pts[i - 1][0])) / (pts[i][0] - pts[i - 1][0]);
  }
  return pts[pts.length - 1][1];
}

/** Geometria dos dois blocos de folhas: tampo curvo com o espelho, os cortes da frente, de trás e de fora. */
export function pageBlocks(T: typeof THREE): THREE.BufferGeometry {
  const { pw, pd, board, lift } = GUESTBOOK;
  const base = lift + board;
  const pos: number[] = [];
  const nor: number[] = [];
  const uvs: number[] = [];
  const idx: number[] = [];
  const push = (p: readonly number[], n: readonly number[], uv: readonly number[]) => {
    pos.push(p[0], p[1], p[2]);
    nor.push(n[0], n[1], n[2]);
    uvs.push(uv[0], uv[1]);
    return pos.length / 3 - 1;
  };
  const quad = (a: number, b: number, c: number, d: number, facing: readonly number[]) => {
    const P = (i: number) => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
    const [pa, pb, pc] = [P(a), P(b), P(c)];
    const cr = [(pb[1] - pa[1]) * (pc[2] - pa[2]) - (pb[2] - pa[2]) * (pc[1] - pa[1]), (pb[2] - pa[2]) * (pc[0] - pa[0]) - (pb[0] - pa[0]) * (pc[2] - pa[2]), (pb[0] - pa[0]) * (pc[1] - pa[1]) - (pb[1] - pa[1]) * (pc[0] - pa[0])];
    if (cr[0] * facing[0] + cr[1] * facing[1] + cr[2] * facing[2] < 0) idx.push(a, d, c, a, c, b);
    else idx.push(a, b, c, a, c, d);
  };
  const zs = [-pd / 2, 0, pd / 2];
  /** Normal suave do tampo na posição `i` do perfil (lado `side`). */
  const slopeN = (i: number, side: 1 | -1): [number, number, number] => {
    const a = PAGE_PROFILE[Math.max(0, i - 1)];
    const b = PAGE_PROFILE[Math.min(PAGE_PROFILE.length - 1, i + 1)];
    const ds = b[0] - a[0];
    const dh = b[1] - a[1];
    const l = Math.hypot(ds, dh) || 1;
    return [(-dh / l) * side, ds / l, 0];
  };
  /** v do espelho para a profundidade z (o fundo, −z, é o alto do canvas) e o u para x. */
  const vOf = (z: number) => EDGE + (1 - EDGE) * (0.5 - z / pd);
  const uOf = (x: number) => (x + pw) / (2 * pw);
  for (const side of [-1, 1] as const) {
    // tampo
    const grid = PAGE_PROFILE.map(([s, h], i) => zs.map((z) => push([side * s, base + h, z], slopeN(i, side), [uOf(side * s), vOf(z)])));
    for (let i = 0; i < grid.length - 1; i++) for (let k = 0; k < zs.length - 1; k++) quad(grid[i][k], grid[i + 1][k], grid[i + 1][k + 1], grid[i][k + 1], [0, 1, 0]);
    // cortes da frente (+z) e de trás (−z): a faixa entre a tábua e o tampo, com a pilha de folhas de lado
    for (const z of [pd / 2, -pd / 2] as const) {
      const n: [number, number, number] = [0, 0, Math.sign(z)];
      const strip = PAGE_PROFILE.map(([s, h]) => [push([side * s, base, z], n, [0.1 + (s / pw) * 0.8, 0.002]), push([side * s, base + h, z], n, [0.1 + (s / pw) * 0.8, EDGE * 0.96])]);
      for (let i = 0; i < strip.length - 1; i++) quad(strip[i][0], strip[i + 1][0], strip[i + 1][1], strip[i][1], n);
    }
    // corte de fora (a borda do bloco)
    const out: [number, number, number] = [side, 0, 0];
    const h = PAGE_PROFILE[PAGE_PROFILE.length - 1][1];
    const a = push([side * pw, base, -pd / 2], out, [0.1, 0.002]);
    const b = push([side * pw, base, pd / 2], out, [0.9, 0.002]);
    const c = push([side * pw, base + h, pd / 2], out, [0.9, EDGE * 0.96]);
    const d = push([side * pw, base + h, -pd / 2], out, [0.1, EDGE * 0.96]);
    quad(a, b, c, d, out);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute("normal", new T.Float32BufferAttribute(nor, 3));
  geo.setAttribute("uv", new T.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

export type GuestbookParts = {
  root: THREE.Group;
  cover: THREE.Mesh;
  pages: THREE.Mesh;
  /** Textura das folhas e o redesenho (uma vez por mudança de conteúdo). */
  spread: { texture: THREE.CanvasTexture; setRows(rows: readonly GuestRow[]): void };
};

export function buildGuestbook(m: Maker, rows: readonly GuestRow[] = GUESTBOOK_ROWS): GuestbookParts {
  const { T, kit } = m;
  const { pw, pd, board, over, lift } = GUESTBOOK;
  const root = new T.Group();
  root.name = "livro-de-visitas";
  root.userData.dynamic = true;

  const coverMat = kit.phong({ map: m.tex("livro-capa", drawGuestbookCover, 128), shininess: 8, specular: 0x0c0c0a });
  const cell = atlasCell(1, 1, 0, 0.002);
  const A = createAssembly(T);
  // tábuas (esquerda e direita) e lombada
  const bx = pw + over;
  for (const s of [-1, 1]) A.add(chamferBox(T, bx - 0.004, board, pd + 2 * over, { chamfer: 0.0012, seg: 1, uv: { mode: "face" } }), cell, { x: s * (0.004 + (bx - 0.004) / 2), y: lift + board / 2 });
  A.add(chamferBox(T, 0.012, board + 0.0006, pd + 2 * over, { chamfer: 0.0015, seg: 1, uv: { mode: "face" } }), cell, { x: 0, y: lift + (board + 0.0006) / 2 - 0.0003 });
  // fita: sai da calha, corre por cima da página da direita, passa a borda da frente e deita no balcão
  const base = lift + board;
  const ribbonX = 0.014;
  const onPage = base + pageHeightAt(ribbonX + 0.005) + 0.0007;
  const ribbonGeo = bentSheet(T, {
    profile: [
      [-0.05, onPage],
      [pd / 2 - 0.004, onPage],
      [pd / 2 + 0.001, onPage - 0.0014],
      [pd / 2 + over + 0.001, lift + 0.0006],
      [pd / 2 + over + 0.012, lift + 0.0005],
      [pd / 2 + over + 0.05, lift + 0.0005],
    ],
    width: 0.007,
    thickness: 0.0007,
    along: "z",
    plain: [0.5, 0.5],
  });
  A.add(ribbonGeo, cell, { x: ribbonX });
  const cover = m.mesh(m.own(A.build()), coverMat, root, 0, 0, 0, { name: "livro-capa" });

  // folhas
  const spreadTex = m.tex("livro-folhas", drawGuestbookSpread(GUESTBOOK_HEAD, rows), 256);
  const pagesMat = kit.phong({ map: spreadTex, shininess: 6, specular: 0x100e0a });
  const pages = m.mesh(m.own(pageBlocks(T)), pagesMat, root, 0, 0, 0, { name: "livro-folhas" });

  return { root, cover, pages, spread: { texture: spreadTex, setRows: (r) => repaintTexture(spreadTex, drawGuestbookSpread(GUESTBOOK_HEAD, r)) } };
}
