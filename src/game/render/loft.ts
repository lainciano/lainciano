import type * as THREE from "three";

/**
 * Loft de anéis (B13): uma superfície fechada por uma pilha de anéis de `K` pontos (casaco, chapéu, vaso: tudo o que é um
 * tubo que muda de seção). Cada anel é uma lista de pontos do mundo da peça; a costura (último ponto = primeiro) leva
 * vértices duplicados só para a UV, e as normais da costura são a média dos dois lados (sem emenda visível na luz).
 *
 * A orientação das faces não depende da ordem em que os anéis foram escritos: cada triângulo é virado para longe do centro
 * dos anéis que o cercam (o corpo) ou do centro da pilha inteira (as tampas). Serve para sólidos de seção convexa ou quase
 * (dobras de pano incluídas); uma peça muito côncava pede centros próprios.
 * Sem three em tempo de execução (o módulo chega por parâmetro).
 */
export type V3 = readonly [number, number, number];

export type LoftOptions = {
  /** Tampa o primeiro / o último anel com um leque (padrão: nenhuma). */
  capStart?: boolean;
  capEnd?: boolean;
  /**
   * Ponto de referência da orientação do corpo entre o anel `i` e o `i + 1` (padrão: o meio dos dois centros). Quem tem faces
   * quase horizontais (a aba de um chapéu, o prato de uma copa) passa um ponto por cima ou por baixo para a conta não dar ~0.
   */
  ref?: (pair: number, fallback: V3) => V3;
  /** UV de (anel, ponto); padrão: u = ponto/K ao redor, v = anel/(R − 1) ao longo. */
  uv?: (ring: number, k: number, rings: number, points: number) => [number, number];
};

const centroid = (ring: readonly V3[]): [number, number, number] => {
  const c: [number, number, number] = [0, 0, 0];
  for (const p of ring) {
    c[0] += p[0];
    c[1] += p[1];
    c[2] += p[2];
  }
  return [c[0] / ring.length, c[1] / ring.length, c[2] / ring.length];
};

export function loftGeometry(three: typeof THREE, rings: readonly (readonly V3[])[], o: LoftOptions = {}): THREE.BufferGeometry {
  const R = rings.length;
  const K = rings[0].length;
  const uvOf = o.uv ?? ((i: number, k: number, r: number, n: number): [number, number] => [k / n, i / (r - 1)]);
  const pos: number[] = [];
  const uvs: number[] = [];
  const idx: number[] = [];
  const centers = rings.map(centroid);
  const whole = centroid(centers);
  const refs: V3[] = []; // referência de orientação de cada triângulo (por índice de triângulo)

  const ids: number[][] = rings.map((ring, i) => {
    const row: number[] = [];
    for (let k = 0; k <= K; k++) {
      const p = ring[k % K];
      row.push(pos.length / 3);
      pos.push(p[0], p[1], p[2]);
      const uv = uvOf(i, k, R, K);
      uvs.push(uv[0], uv[1]);
    }
    return row;
  });
  const tri = (a: number, b: number, c: number, ref: V3) => {
    idx.push(a, b, c);
    refs.push(ref);
  };
  for (let i = 0; i < R - 1; i++) {
    const mid: V3 = [(centers[i][0] + centers[i + 1][0]) / 2, (centers[i][1] + centers[i + 1][1]) / 2, (centers[i][2] + centers[i + 1][2]) / 2];
    const ref = o.ref ? o.ref(i, mid) : mid;
    for (let k = 0; k < K; k++) {
      tri(ids[i][k], ids[i][k + 1], ids[i + 1][k + 1], ref);
      tri(ids[i][k], ids[i + 1][k + 1], ids[i + 1][k], ref);
    }
  }
  const cap = (i: number) => {
    const c = pos.length / 3;
    pos.push(centers[i][0], centers[i][1], centers[i][2]);
    uvs.push(0.5, i === 0 ? 0 : 1);
    // os vértices do anel da tampa são reaproveitados (a UV da borda do anel serve: o miolo é um leque)
    for (let k = 0; k < K; k++) tri(c, ids[i][k], ids[i][k + 1], whole);
  };
  if (o.capStart) cap(0);
  if (o.capEnd) cap(R - 1);

  // vira cada triângulo para longe da referência dele
  const P = (i: number): V3 => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
  for (let t = 0; t < idx.length; t += 3) {
    const [a, b, c] = [P(idx[t]), P(idx[t + 1]), P(idx[t + 2])];
    const n: V3 = [(b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])];
    const m: V3 = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3];
    const r = refs[t / 3];
    if (n[0] * (m[0] - r[0]) + n[1] * (m[1] - r[1]) + n[2] * (m[2] - r[2]) < 0) {
      const tmp = idx[t + 1];
      idx[t + 1] = idx[t + 2];
      idx[t + 2] = tmp;
    }
  }

  const geo = new three.BufferGeometry();
  geo.setAttribute("position", new three.Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new three.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  // costura: a média das normais dos dois lados
  const nor = geo.getAttribute("normal");
  for (const row of ids) {
    const a = row[0];
    const b = row[K];
    const nx = nor.getX(a) + nor.getX(b);
    const ny = nor.getY(a) + nor.getY(b);
    const nz = nor.getZ(a) + nor.getZ(b);
    const len = Math.hypot(nx, ny, nz) || 1;
    nor.setXYZ(a, nx / len, ny / len, nz / len);
    nor.setXYZ(b, nx / len, ny / len, nz / len);
  }
  nor.needsUpdate = true;
  return geo;
}

/** Anel de `K` pontos em torno do eixo y de um centro, com meias-medidas `rx`, `rz` (elipse) e o expoente de uma superelipse (2 = elipse). */
export function ellipseRing(K: number, cx: number, y: number, cz: number, rx: number, rz: number, opts: { power?: number; phase?: number; mod?: (angle: number) => number } = {}): V3[] {
  const out: V3[] = [];
  const e = 2 / (opts.power ?? 2);
  for (let k = 0; k < K; k++) {
    const a = (k / K) * Math.PI * 2 + (opts.phase ?? 0);
    const c = Math.cos(a);
    const s = Math.sin(a);
    const f = opts.mod ? opts.mod(a) : 1;
    out.push([cx + rx * f * Math.sign(s) * Math.abs(s) ** e, y, cz + rz * f * Math.sign(c) * Math.abs(c) ** e]);
  }
  return out;
}
