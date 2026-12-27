/**
 * Atlas do lightmap da casca (spec do transplante A2): cada superfície plana da sala (piso, teto, cada parede) vira
 * uma ilha retangular no atlas, com a UV2 por projeção no plano dela (a casca é alinhada aos eixos; desdobrar não é
 * preciso). O texel da borda da ilha fica EM CIMA da borda da peça (n + 1 texels por lado): a filtragem nunca
 * extrapola para fora da ilha, e a folga em volta (dilatada no assado) cobre o resto. Puro, sem three.
 */

export type V3 = readonly [number, number, number];
/** `u` e `v`: as arestas inteiras da ilha em metros (não unitárias); `normal`: para onde a face olha. */
export type Frame = { origin: V3; u: V3; v: V3; normal: V3 };
/** Posição (x, y) e tamanho (w, h) em texels, sem a folga. */
export type Island = { name: string; x: number; y: number; w: number; h: number; frame: Frame };

/** Tolerância de "está no plano" (m). */
const PLANE_TOL = 0.002;

/**
 * Moldura de um plano alinhado aos eixos a partir dos pontos (em mundo) das malhas que o formam e da normal delas:
 * a origem no canto mínimo, `u` e `v` nos dois eixos que sobram (no piso e no teto x e z; nas paredes o eixo
 * horizontal e o y). Recusa normal torta e ponto fora do plano.
 */
export function planeFrame(points: readonly ArrayLike<number>[], normal: V3): { ok: true; frame: Frame } | { ok: false; reason: string } {
  const k = [0, 1, 2].find((a) => Math.abs(normal[a]) > 0.999);
  if (k === undefined) return { ok: false, reason: `normal fora dos eixos (${normal.map((n) => n.toFixed(3)).join(", ")})` };
  // eixos do plano: piso/teto (k = y) → x, z; paredes → o eixo horizontal e o y
  const [ua, va] = k === 1 ? [0, 2] : k === 0 ? [2, 1] : [0, 1];
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  let count = 0;
  for (const p of points)
    for (let i = 0; i + 2 < p.length; i += 3) {
      for (let a = 0; a < 3; a++) {
        min[a] = Math.min(min[a], p[i + a]);
        max[a] = Math.max(max[a], p[i + a]);
      }
      count += 1;
    }
  if (count < 3) return { ok: false, reason: "pontos de menos" };
  if (max[k] - min[k] > PLANE_TOL) return { ok: false, reason: `fora do plano (${(max[k] - min[k]).toFixed(4)} m no eixo ${k})` };
  const origin: [number, number, number] = [min[0], min[1], min[2]];
  origin[k] = (min[k] + max[k]) / 2;
  const u: [number, number, number] = [0, 0, 0];
  const v: [number, number, number] = [0, 0, 0];
  u[ua] = max[ua] - min[ua];
  v[va] = max[va] - min[va];
  if (!(u[ua] > 1e-4 && v[va] > 1e-4)) return { ok: false, reason: "plano degenerado" };
  const n: [number, number, number] = [0, 0, 0];
  n[k] = Math.sign(normal[k]);
  return { ok: true, frame: { origin, u, v, normal: n } };
}

/** Texels de um lado de `meters` na densidade dada: um a cada 1/densidade, mais o da borda; nunca menos de 2. */
export function islandSize(meters: number, density: number): number {
  return Math.max(2, Math.ceil(meters * density - 1e-6) + 1);
}

/**
 * Prateleiras: as ilhas mais altas primeiro (estável), da esquerda para a direita, `pad` texels de folga em volta de
 * cada uma. A largura é a pedida (ou a da ilha mais larga, se não couber); a altura sobe ao múltiplo de 4. Os
 * retângulos voltam na ordem de entrada.
 */
export function packIslands(items: readonly { name: string; w: number; h: number }[], o: { width: number; pad: number }): { width: number; height: number; rects: { name: string; x: number; y: number; w: number; h: number }[] } {
  const pad = o.pad;
  const width = Math.max(o.width, ...items.map((i) => i.w + 2 * pad));
  const order = items.map((it, i) => ({ it, i })).sort((a, b) => b.it.h - a.it.h || a.i - b.i);
  const rects: { name: string; x: number; y: number; w: number; h: number }[] = new Array(items.length);
  let x = 0;
  let y = 0;
  let row = 0;
  for (const { it, i } of order) {
    const cw = it.w + 2 * pad;
    const ch = it.h + 2 * pad;
    if (x > 0 && x + cw > width) {
      y += row;
      x = 0;
      row = 0;
    }
    rects[i] = { name: it.name, x: x + pad, y: y + pad, w: it.w, h: it.h };
    x += cw;
    row = Math.max(row, ch);
  }
  const height = Math.max(4, Math.ceil((y + row) / 4) * 4);
  return { width, height, rects };
}

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Parâmetros (s, t) ∈ [0, 1]² do ponto no plano da ilha. */
export function paramOf(frame: Frame, p: V3): [number, number] {
  const d: V3 = [p[0] - frame.origin[0], p[1] - frame.origin[1], p[2] - frame.origin[2]];
  return [dot(d, frame.u) / dot(frame.u, frame.u), dot(d, frame.v) / dot(frame.v, frame.v)];
}

/** Distância (com sinal, ao longo da normal) do ponto ao plano da ilha. */
export function planeDistance(frame: Frame, p: V3): number {
  return dot([p[0] - frame.origin[0], p[1] - frame.origin[1], p[2] - frame.origin[2]], frame.normal);
}

/** UV2 do ponto (em mundo) no atlas: o canto da peça no centro do texel do canto da ilha. */
export function uvOf(island: Island, atlas: { width: number; height: number }, p: V3): [number, number] {
  const [s, t] = paramOf(island.frame, p);
  return [(island.x + 0.5 + s * (island.w - 1)) / atlas.width, (island.y + 0.5 + t * (island.h - 1)) / atlas.height];
}

/** Ponto do plano em (s, t). */
export function pointAt(frame: Frame, s: number, t: number): [number, number, number] {
  const { origin: o, u, v } = frame;
  return [o[0] + u[0] * s + v[0] * t, o[1] + u[1] * s + v[1] * t, o[2] + u[2] * s + v[2] * t];
}

/** Centro do texel (i, j) da ilha, em mundo. */
export function texelPoint(island: Island, i: number, j: number): [number, number, number] {
  return pointAt(island.frame, i / (island.w - 1), j / (island.h - 1));
}
