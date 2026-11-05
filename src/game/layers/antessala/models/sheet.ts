import type * as THREE from "three";
import type { Draw } from "../../../render/paint";

/**
 * Folha de papel curva (B10): páginas do livro de visitas, a folha que sai do rolo da máquina e a carta dobrada.
 *
 * `bentSheet` extruda um perfil (uma poligonal em dois eixos) ao longo de uma largura e dá espessura de verdade à
 * folha: o lado "da frente" (o que leva a escrita), o de trás (liso, um texel fixo) e as quatro bordas, tudo fechado
 * (a sombra da lâmpada só enxerga as faces de trás de um sólido fechado; uma folha sem espessura ficaria sem sombra).
 * As normais do perfil são suavizadas entre os segmentos (o papel dobra redondo, sem quina), as das bordas são planas.
 *
 * Eixos: o perfil vive no plano (`along`, y); a largura corre no outro eixo horizontal. O sentido do perfil define a
 * frente: ela fica à ESQUERDA de quem anda pelo perfil (girando a direção +90° no plano along-y); `flip` troca.
 */

export type SheetOptions = {
  /** Poligonal (along, y) da linha média da folha, da primeira ponta à segunda. */
  profile: readonly (readonly [number, number])[];
  /** Largura total (m), centrada em 0. */
  width: number;
  /** Espessura (m). */
  thickness: number;
  /** Eixo horizontal do perfil; a largura corre no outro. */
  along: "x" | "z";
  /** Troca a frente. */
  flip?: boolean;
  /** UV da frente: u (largura, 0..1) e v (comprimento do perfil, 0..1) viram um ponto da textura. */
  uv?(u: number, v: number): [number, number];
  /** Onde a TRÁS e as bordas leem a textura (um texel só: papel liso). */
  plain: readonly [number, number];
  /** Divisões da largura (padrão 1). */
  across?: number;
};

type P2 = readonly [number, number];

/** Normal à esquerda (no plano along-y) de cada ponto do perfil, média das normais dos segmentos vizinhos. */
export function profileNormals(profile: readonly P2[]): [number, number][] {
  const seg = profile.slice(1).map((p, i): [number, number] => {
    const dx = p[0] - profile[i][0];
    const dy = p[1] - profile[i][1];
    const l = Math.hypot(dx, dy) || 1;
    return [-dy / l, dx / l];
  });
  return profile.map((_, i) => {
    const a = seg[Math.max(0, i - 1)];
    const b = seg[Math.min(seg.length - 1, i)];
    const nx = a[0] + b[0];
    const ny = a[1] + b[1];
    const l = Math.hypot(nx, ny) || 1;
    return [nx / l, ny / l];
  });
}

/** Comprimento do perfil acumulado até cada ponto (m). */
export function profileLengths(profile: readonly P2[]): number[] {
  const out = [0];
  for (let i = 1; i < profile.length; i++) out.push(out[i - 1] + Math.hypot(profile[i][0] - profile[i - 1][0], profile[i][1] - profile[i - 1][1]));
  return out;
}

export function bentSheet(three: typeof THREE, o: SheetOptions): THREE.BufferGeometry {
  const sign = o.flip ? -1 : 1;
  const normals = profileNormals(o.profile).map(([x, y]): [number, number] => [x * sign, y * sign]);
  const lens = profileLengths(o.profile);
  const total = lens[lens.length - 1] || 1;
  const nAcross = Math.max(1, o.across ?? 1);
  const half = o.thickness / 2;
  const pos: number[] = [];
  const nor: number[] = [];
  const uvs: number[] = [];
  const idx: number[] = [];
  /** Posição 3D de um ponto do perfil deslocado `offset` ao longo da normal e `w` na largura. */
  const at = (i: number, offset: number, w: number): [number, number, number] => {
    const a = o.profile[i][0] + normals[i][0] * offset;
    const y = o.profile[i][1] + normals[i][1] * offset;
    return o.along === "x" ? [a, y, w] : [w, y, a];
  };
  const dir = (nx: number, ny: number): [number, number, number] => (o.along === "x" ? [nx, ny, 0] : [0, ny, nx]);
  const push = (p: readonly number[], n: readonly number[], uv: readonly number[]) => {
    pos.push(p[0], p[1], p[2]);
    nor.push(n[0], n[1], n[2]);
    uvs.push(uv[0], uv[1]);
    return pos.length / 3 - 1;
  };
  /** Quad (a, b, c, d) com a ordem corrigida para a normal `n`. */
  const quad = (a: number, b: number, c: number, d: number, n: readonly number[]) => {
    const P = (i: number) => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
    const [pa, pb, pc] = [P(a), P(b), P(c)];
    const cr = [(pb[1] - pa[1]) * (pc[2] - pa[2]) - (pb[2] - pa[2]) * (pc[1] - pa[1]), (pb[2] - pa[2]) * (pc[0] - pa[0]) - (pb[0] - pa[0]) * (pc[2] - pa[2]), (pb[0] - pa[0]) * (pc[1] - pa[1]) - (pb[1] - pa[1]) * (pc[0] - pa[0])];
    if (cr[0] * n[0] + cr[1] * n[1] + cr[2] * n[2] < 0) idx.push(a, d, c, a, c, b);
    else idx.push(a, b, c, a, c, d);
  };
  const ws = Array.from({ length: nAcross + 1 }, (_, k) => -o.width / 2 + (o.width * k) / nAcross);
  const front = (u: number, v: number) => (o.uv ? o.uv(u, v) : [u, v]);

  for (const [side, offset] of [
    ["front", half],
    ["back", -half],
  ] as const) {
    const rows: number[][] = [];
    for (let i = 0; i < o.profile.length; i++) {
      const n = dir(normals[i][0] * (side === "front" ? 1 : -1), normals[i][1] * (side === "front" ? 1 : -1));
      const row = ws.map((w, k) => push(at(i, offset, w), n, side === "front" ? front(k / nAcross, lens[i] / total) : o.plain));
      rows.push(row);
    }
    for (let i = 0; i < rows.length - 1; i++) for (let k = 0; k < nAcross; k++) quad(rows[i][k], rows[i][k + 1], rows[i + 1][k + 1], rows[i + 1][k], dir(normals[i][0] * (side === "front" ? 1 : -1), normals[i][1] * (side === "front" ? 1 : -1)));
  }
  // bordas de largura (±w): uma faixa plana de ponta a ponta do perfil
  for (const [w, s] of [
    [ws[0], -1],
    [ws[nAcross], 1],
  ] as const) {
    const n: [number, number, number] = o.along === "x" ? [0, 0, s] : [s, 0, 0];
    const col = o.profile.map((_, i) => [push(at(i, half, w), n, o.plain), push(at(i, -half, w), n, o.plain)]);
    for (let i = 0; i < col.length - 1; i++) quad(col[i][0], col[i][1], col[i + 1][1], col[i + 1][0], n);
  }
  // pontas do perfil (a primeira e a última): uma faixa fina cada
  for (const i of [0, o.profile.length - 1]) {
    const a = i === 0 ? o.profile[1] : o.profile[i - 1];
    const b = o.profile[i];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const l = Math.hypot(dx, dy) || 1;
    const n = dir(dx / l, dy / l);
    const sgn = i === 0 ? -1 : 1;
    const nn = n.map((c) => c * sgn) as [number, number, number];
    for (let k = 0; k < nAcross; k++) {
      const a0 = push(at(i, half, ws[k]), nn, o.plain);
      const a1 = push(at(i, half, ws[k + 1]), nn, o.plain);
      const b1 = push(at(i, -half, ws[k + 1]), nn, o.plain);
      const b0 = push(at(i, -half, ws[k]), nn, o.plain);
      quad(a0, a1, b1, b0, nn);
    }
  }
  const geo = new three.BufferGeometry();
  geo.setAttribute("position", new three.Float32BufferAttribute(pos, 3));
  geo.setAttribute("normal", new three.Float32BufferAttribute(nor, 3));
  geo.setAttribute("uv", new three.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Troca o desenho de uma textura de canvas do kit (conteúdo trocável: o livro de visitas e a folha da máquina mudam de
 * visita para visita, B19/B20). Redesenha UMA vez, quando o conteúdo muda, e avisa a GPU; nunca por quadro. O tamanho
 * do canvas fica como está.
 */
export function repaintTexture(texture: THREE.CanvasTexture, draw: Draw): void {
  const canvas = texture.image as HTMLCanvasElement;
  const g = canvas.getContext("2d");
  if (!g) return;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = 1;
  g.globalCompositeOperation = "source-over";
  g.clearRect(0, 0, canvas.width, canvas.height);
  draw(g, canvas.width, canvas.height);
  texture.needsUpdate = true;
}
