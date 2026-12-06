/**
 * Escultor por campo de distância (F4, 06/12): formas orgânicas (mão, cachorro) como uma superfície implícita só,
 * feita de primitivas que se fundem suave (`smin`), poligonizada por "surface nets" numa malha contínua e densa.
 * As normais saem do gradiente do campo no vértice, então detalhe menor que a célula (vinco, cutícula, nó) aparece
 * na luz sem custar triângulo. Puro (sem three): a mão e o Vigia montam a geometria em cima disto.
 *
 * - Faixa estreita: avalia uma grade grossa (4 células) e só refina onde a superfície pode passar.
 * - Vértices projetados na superfície (2 passos de Newton) e normais por diferença central.
 */

export type Vec3 = [number, number, number];
export type Field = (x: number, y: number, z: number) => number;

/* ------------------------------------------------------------------ funções de forma */

/** União suave polinomial (iq): `k` é a largura da costura em metros. */
export function smin(a: number, b: number, k: number): number {
  if (k <= 0) return Math.min(a, b);
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

/** Interseção suave (o avesso de `smin`): para escavar com borda macia. */
export function smax(a: number, b: number, k: number): number {
  return -smin(-a, -b, k);
}

/** Cone arredondado de `a` (raio `ra`) a `b` (raio `rb`), distância exata (iq). */
export function roundCone(px: number, py: number, pz: number, a: Vec3, b: Vec3, ra: number, rb: number): number {
  const bax = b[0] - a[0];
  const bay = b[1] - a[1];
  const baz = b[2] - a[2];
  const l2 = bax * bax + bay * bay + baz * baz;
  const rr = ra - rb;
  const a2 = l2 - rr * rr;
  const il2 = 1 / l2;
  const pax = px - a[0];
  const pay = py - a[1];
  const paz = pz - a[2];
  const y = pax * bax + pay * bay + paz * baz;
  const z = y - l2;
  const qx = pax * l2 - bax * y;
  const qy = pay * l2 - bay * y;
  const qz = paz * l2 - baz * y;
  const x2 = qx * qx + qy * qy + qz * qz;
  const y2 = y * y * l2;
  const z2 = z * z * l2;
  const k = Math.sign(rr) * rr * rr * x2;
  if (Math.sign(z) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - rb;
  if (Math.sign(y) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - ra;
  return (Math.sqrt(x2 * a2 * il2) + y * rr) * il2 - ra;
}

/** Elipsoide de semi-eixos `r` num referencial (`c` centro; `ex`, `ey`, `ez` eixos unitários). Aproximação de iq. */
export function ellipsoid(px: number, py: number, pz: number, c: Vec3, ex: Vec3, ey: Vec3, ez: Vec3, r: Vec3): number {
  const dx = px - c[0];
  const dy = py - c[1];
  const dz = pz - c[2];
  const lx = (dx * ex[0] + dy * ex[1] + dz * ex[2]) / r[0];
  const ly = (dx * ey[0] + dy * ey[1] + dz * ey[2]) / r[1];
  const lz = (dx * ez[0] + dy * ez[1] + dz * ez[2]) / r[2];
  const k0 = Math.hypot(lx, ly, lz);
  const k1 = Math.hypot(lx / r[0], ly / r[1], lz / r[2]);
  return k1 === 0 ? -Math.min(r[0], r[1], r[2]) : (k0 * (k0 - 1)) / k1;
}

/** Cilindro infinito ao longo de `z` (raio `r`, centro em x, y). */
export function cylinderZ(px: number, py: number, cx: number, cy: number, r: number): number {
  return Math.hypot(px - cx, py - cy) - r;
}

/* ------------------------------------------------------------------ vetores pequenos */

export const v3 = {
  sub: (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  add: (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  scale: (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s],
  dot: (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: (a: Vec3): number => Math.hypot(a[0], a[1], a[2]),
  norm: (a: Vec3): Vec3 => {
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  },
  lerp: (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
  /** Componente de `a` perpendicular a `n` (unitário), normalizada. */
  ortho: (a: Vec3, n: Vec3): Vec3 => {
    const k = a[0] * n[0] + a[1] * n[1] + a[2] * n[2];
    return v3.norm([a[0] - n[0] * k, a[1] - n[1] * k, a[2] - n[2] * k]);
  },
};

/** Ruído de valor 3D suave (determinístico), em −1..1. */
export function noise3(x: number, y: number, z: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const fx = x - xi;
  const fy = y - yi;
  const fz = z - zi;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const w = fz * fz * (3 - 2 * fz);
  const h = (i: number, j: number, k: number) => {
    let n = (i * 374761393 + j * 668265263 + k * 1274126177) | 0;
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) & 0xffff) / 32767.5 - 1;
  };
  const a = h(xi, yi, zi) + (h(xi + 1, yi, zi) - h(xi, yi, zi)) * u;
  const b = h(xi, yi + 1, zi) + (h(xi + 1, yi + 1, zi) - h(xi, yi + 1, zi)) * u;
  const c = h(xi, yi, zi + 1) + (h(xi + 1, yi, zi + 1) - h(xi, yi, zi + 1)) * u;
  const d = h(xi, yi + 1, zi + 1) + (h(xi + 1, yi + 1, zi + 1) - h(xi, yi + 1, zi + 1)) * u;
  const ab = a + (b - a) * v;
  const cd = c + (d - c) * v;
  return ab + (cd - ab) * w;
}

/* ------------------------------------------------------------------ poligonização */

export type Polygonized = {
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint32Array;
};

export type PolygonizeOptions = {
  /** Caixa onde a superfície mora (folga de 2 células é acrescentada). */
  min: Vec3;
  max: Vec3;
  /** Aresta da célula fina, em metros. */
  cell: number;
  /** Passo da diferença central da normal (padrão: 0,25 célula). */
  normalEps?: number;
  /** Só posições e índices (sem projeção nem normais): para simplificar antes. */
  raw?: boolean;
};

const FAR = 1e9;

/**
 * "Surface nets" com faixa estreita: um vértice por célula cruzada (média dos cruzamentos nas arestas), um quadrilátero
 * (dois triângulos) por aresta cruzada, faces para fora (campo negativo dentro).
 */
export function polygonize(field: Field, o: PolygonizeOptions): Polygonized {
  const c = o.cell;
  const pad = 2 * c;
  const ox = o.min[0] - pad;
  const oy = o.min[1] - pad;
  const oz = o.min[2] - pad;
  const nx = Math.ceil((o.max[0] - o.min[0] + 2 * pad) / c) + 1;
  const ny = Math.ceil((o.max[1] - o.min[1] + 2 * pad) / c) + 1;
  const nz = Math.ceil((o.max[2] - o.min[2] + 2 * pad) / c) + 1;
  const at = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  const values = new Float32Array(nx * ny * nz);

  // grade grossa (passo 4) e refinamento só perto da superfície
  const S = 4;
  const cx = Math.ceil((nx - 1) / S) + 1;
  const cy = Math.ceil((ny - 1) / S) + 1;
  const cz = Math.ceil((nz - 1) / S) + 1;
  const coarse = new Float32Array(cx * cy * cz);
  for (let k = 0; k < cz; k++)
    for (let j = 0; j < cy; j++)
      for (let i = 0; i < cx; i++) coarse[i + cx * (j + cy * k)] = field(ox + i * S * c, oy + j * S * c, oz + k * S * c);
  const band = S * c * 1.75;
  for (let k = 0; k < nz; k++) {
    const kc = Math.min(cz - 1, Math.round(k / S));
    for (let j = 0; j < ny; j++) {
      const jc = Math.min(cy - 1, Math.round(j / S));
      for (let i = 0; i < nx; i++) {
        const dc = coarse[Math.min(cx - 1, Math.round(i / S)) + cx * (jc + cy * kc)];
        values[at(i, j, k)] = Math.abs(dc) < band ? field(ox + i * c, oy + j * c, oz + k * c) : dc < 0 ? -FAR : FAR;
      }
    }
  }

  // um vértice por célula cruzada
  const cellVert = new Int32Array((nx - 1) * (ny - 1) * (nz - 1)).fill(-1);
  const cellAt = (i: number, j: number, k: number) => i + (nx - 1) * (j + (ny - 1) * k);
  const pos: number[] = [];
  const EDGES = [
    [0, 1], [2, 3], [4, 5], [6, 7],
    [0, 2], [1, 3], [4, 6], [5, 7],
    [0, 4], [1, 5], [2, 6], [3, 7],
  ] as const;
  const corner = new Float64Array(8);
  for (let k = 0; k < nz - 1; k++)
    for (let j = 0; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        let mask = 0;
        for (let q = 0; q < 8; q++) {
          const v = values[at(i + (q & 1), j + ((q >> 1) & 1), k + ((q >> 2) & 1))];
          corner[q] = v;
          if (v < 0) mask |= 1 << q;
        }
        if (mask === 0 || mask === 255) continue;
        let sx = 0;
        let sy = 0;
        let sz = 0;
        let n = 0;
        for (const [a, b] of EDGES) {
          const va = corner[a];
          const vb = corner[b];
          if (va < 0 === vb < 0) continue;
          const t = Math.abs(va) >= FAR || Math.abs(vb) >= FAR ? 0.5 : va / (va - vb);
          sx += (a & 1) + ((b & 1) - (a & 1)) * t;
          sy += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t;
          sz += ((a >> 2) & 1) + (((b >> 2) & 1) - ((a >> 2) & 1)) * t;
          n++;
        }
        cellVert[cellAt(i, j, k)] = pos.length / 3;
        pos.push(ox + (i + sx / n) * c, oy + (j + sy / n) * c, oz + (k + sz / n) * c);
      }

  // quadriláteros nas arestas cruzadas
  const idx: number[] = [];
  const quad = (a: number, b: number, d: number, e: number, flip: boolean) => {
    if (a < 0 || b < 0 || d < 0 || e < 0) return;
    if (flip) idx.push(a, e, d, a, d, b);
    else idx.push(a, b, d, a, d, e);
  };
  for (let k = 1; k < nz - 1; k++)
    for (let j = 1; j < ny - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        const v0 = values[at(i, j, k)] < 0;
        if (i < nx - 1 && v0 !== values[at(i + 1, j, k)] < 0)
          quad(cellVert[cellAt(i, j - 1, k - 1)], cellVert[cellAt(i, j, k - 1)], cellVert[cellAt(i, j, k)], cellVert[cellAt(i, j - 1, k)], !v0);
        if (j < ny - 1 && v0 !== values[at(i, j + 1, k)] < 0)
          quad(cellVert[cellAt(i - 1, j, k - 1)], cellVert[cellAt(i - 1, j, k)], cellVert[cellAt(i, j, k)], cellVert[cellAt(i, j, k - 1)], !v0);
        if (k < nz - 1 && v0 !== values[at(i, j, k + 1)] < 0)
          quad(cellVert[cellAt(i - 1, j - 1, k)], cellVert[cellAt(i, j - 1, k)], cellVert[cellAt(i, j, k)], cellVert[cellAt(i - 1, j, k)], !v0);
      }

  if (o.raw) return { positions: new Float32Array(pos), normals: new Float32Array(0), indices: new Uint32Array(idx) };
  // projeção na superfície e normais pelo gradiente
  const e = o.normalEps ?? c * 0.25;
  const positions = new Float32Array(pos);
  const normals = new Float32Array(pos.length);
  const grad: Vec3 = [0, 0, 0];
  const gradient = (x: number, y: number, z: number) => {
    grad[0] = field(x + e, y, z) - field(x - e, y, z);
    grad[1] = field(x, y + e, z) - field(x, y - e, z);
    grad[2] = field(x, y, z + e) - field(x, y, z - e);
    const l = Math.hypot(grad[0], grad[1], grad[2]) || 1;
    grad[0] /= l;
    grad[1] /= l;
    grad[2] /= l;
  };
  for (let v = 0; v < positions.length; v += 3) {
    let x = positions[v];
    let y = positions[v + 1];
    let z = positions[v + 2];
    for (let it = 0; it < 1; it++) {
      const d = field(x, y, z);
      gradient(x, y, z);
      const step = Math.max(-c, Math.min(c, d));
      x -= grad[0] * step;
      y -= grad[1] * step;
      z -= grad[2] * step;
    }
    positions[v] = x;
    positions[v + 1] = y;
    positions[v + 2] = z;
    gradient(x, y, z);
    normals[v] = grad[0];
    normals[v + 1] = grad[1];
    normals[v + 2] = grad[2];
  }
  return { positions, normals, indices: new Uint32Array(idx) };
}

/* ------------------------------------------------------------------ pesos de pele */

/** Uma primitiva do corpo, com o osso que a carrega e a classe (para selecionar pedaços da malha). */
export type Part = { bone: number; cls: number; d: Field };

export type Weighting = { a: number; b: number; wb: number; cls: number };

/**
 * Pesos por primitiva dona: o osso da primitiva mais próxima (pela distância à superfície dela) e, se houver, o vizinho
 * de cadeia mais próximo, com a mistura caindo em `blend` metros. Dois dedos encostados nunca dividem peso (só
 * pai/filho, por `linked`).
 */
export function skinWeight(parts: readonly Part[], linked: (a: number, b: number) => boolean, blend: number, x: number, y: number, z: number): Weighting {
  let best = -1;
  let bestD = Infinity;
  const ds = new Float64Array(parts.length);
  for (let i = 0; i < parts.length; i++) {
    const d = parts[i].d(x, y, z);
    ds[i] = d;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  const a = parts[best].bone;
  let other = -1;
  let otherD = Infinity;
  for (let i = 0; i < parts.length; i++) {
    const b = parts[i].bone;
    if (b === a || !linked(a, b)) continue;
    if (ds[i] < otherD) {
      otherD = ds[i];
      other = b;
    }
  }
  const wb = other < 0 ? 0 : 0.5 * Math.max(0, 1 - (otherD - bestD) / blend);
  return { a, b: other < 0 ? a : other, wb, cls: parts[best].cls };
}

/* ------------------------------------------------------------------ simplificação */

/**
 * Simplificação por colapso de arestas com erro quadrático (Garland–Heckbert): junta o vértice de menor custo
 * até restar `target` triângulos, sem virar face. `keep` (0..1 por vértice) encarece o colapso onde há detalhe
 * (unhas, juntas). Devolve posições e índices novos; as normais o chamador recalcula pelo campo.
 */
export function simplify(positions: Float32Array, indices: Uint32Array, target: number, keep?: (x: number, y: number, z: number) => number): { positions: Float32Array; indices: Uint32Array } {
  const nv = positions.length / 3;
  const P = Float64Array.from(positions);
  const F = Int32Array.from(indices);
  const nf = F.length / 3;
  const alive = new Uint8Array(nf).fill(1);
  const Q = new Float64Array(nv * 10);
  const weight = new Float64Array(nv).fill(1);
  if (keep) for (let v = 0; v < nv; v++) weight[v] = 1 + 60 * keep(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]);
  const vf: number[][] = Array.from({ length: nv }, () => []);
  for (let f = 0; f < nf; f++) {
    const a = F[f * 3];
    const b = F[f * 3 + 1];
    const c = F[f * 3 + 2];
    vf[a].push(f);
    vf[b].push(f);
    vf[c].push(f);
    const ux = P[b * 3] - P[a * 3];
    const uy = P[b * 3 + 1] - P[a * 3 + 1];
    const uz = P[b * 3 + 2] - P[a * 3 + 2];
    const wx = P[c * 3] - P[a * 3];
    const wy = P[c * 3 + 1] - P[a * 3 + 1];
    const wz = P[c * 3 + 2] - P[a * 3 + 2];
    let nx = uy * wz - uz * wy;
    let ny = uz * wx - ux * wz;
    let nz = ux * wy - uy * wx;
    const area = Math.hypot(nx, ny, nz);
    if (area === 0) continue;
    nx /= area;
    ny /= area;
    nz /= area;
    const d = -(nx * P[a * 3] + ny * P[a * 3 + 1] + nz * P[a * 3 + 2]);
    const q = [nx * nx, nx * ny, nx * nz, nx * d, ny * ny, ny * nz, ny * d, nz * nz, nz * d, d * d];
    for (const v of [a, b, c]) for (let k = 0; k < 10; k++) Q[v * 10 + k] += q[k] * area;
  }
  const err = (q: Float64Array, o: number, x: number, y: number, z: number) =>
    q[o] * x * x + 2 * q[o + 1] * x * y + 2 * q[o + 2] * x * z + 2 * q[o + 3] * x + q[o + 4] * y * y + 2 * q[o + 5] * y * z + 2 * q[o + 6] * y + q[o + 7] * z * z + 2 * q[o + 8] * z + q[o + 9];
  const sum = new Float64Array(10);
  /** Custo do colapso a→b e a posição escolhida (a melhor entre as pontas e o meio). */
  const best = (a: number, b: number): [number, number, number, number] => {
    for (let k = 0; k < 10; k++) sum[k] = Q[a * 10 + k] + Q[b * 10 + k];
    let bc = Infinity;
    let bx = 0;
    let by = 0;
    let bz = 0;
    for (const t of [0, 0.5, 1]) {
      const x = P[a * 3] + (P[b * 3] - P[a * 3]) * t;
      const y = P[a * 3 + 1] + (P[b * 3 + 1] - P[a * 3 + 1]) * t;
      const z = P[a * 3 + 2] + (P[b * 3 + 2] - P[a * 3 + 2]) * t;
      const e = err(sum, 0, x, y, z);
      if (e < bc) {
        bc = e;
        bx = x;
        by = y;
        bz = z;
      }
    }
    return [Math.max(0, bc) * Math.max(weight[a], weight[b]), bx, by, bz];
  };
  // pilha mínima de arestas (custo, a, b, carimbo)
  const hc: number[] = [];
  const ha: number[] = [];
  const hb: number[] = [];
  const hs: number[] = [];
  const stamp = new Int32Array(nv);
  const swap = (i: number, j: number) => {
    [hc[i], hc[j]] = [hc[j], hc[i]];
    [ha[i], ha[j]] = [ha[j], ha[i]];
    [hb[i], hb[j]] = [hb[j], hb[i]];
    [hs[i], hs[j]] = [hs[j], hs[i]];
  };
  const push = (a: number, b: number) => {
    const [c] = best(a, b);
    hc.push(c);
    ha.push(a);
    hb.push(b);
    hs.push(stamp[a] + stamp[b]);
    let i = hc.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (hc[p] <= hc[i]) break;
      swap(i, p);
      i = p;
    }
  };
  const pop = () => {
    const top = [hc[0], ha[0], hb[0], hs[0]];
    const last = hc.length - 1;
    swap(0, last);
    hc.pop();
    ha.pop();
    hb.pop();
    hs.pop();
    let i = 0;
    for (;;) {
      const l = 2 * i + 1;
      const r = l + 1;
      let m = i;
      if (l < hc.length && hc[l] < hc[m]) m = l;
      if (r < hc.length && hc[r] < hc[m]) m = r;
      if (m === i) break;
      swap(i, m);
      i = m;
    }
    return top;
  };
  for (let f = 0; f < nf; f++)
    for (let e = 0; e < 3; e++) {
      const a = F[f * 3 + e];
      const b = F[f * 3 + ((e + 1) % 3)];
      if (a < b) push(a, b);
    }
  const removed = new Uint8Array(nv);
  let faces = nf;
  const normalOf = (f: number, moved: number, x: number, y: number, z: number): [number, number, number] => {
    const v = [F[f * 3], F[f * 3 + 1], F[f * 3 + 2]];
    const p = v.map((i) => (i === moved ? [x, y, z] : [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]));
    const u = [p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]];
    const w = [p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]];
    return [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
  };
  while (faces > target && hc.length) {
    const [, a, b, s] = pop();
    if (removed[a] || removed[b] || s !== stamp[a] + stamp[b]) continue;
    const [, x, y, z] = best(a, b);
    // não vira nenhuma face vizinha
    let flips = false;
    for (const [v, other] of [
      [a, b],
      [b, a],
    ]) {
      for (const f of vf[v]) {
        if (!alive[f]) continue;
        const has = F[f * 3] === other || F[f * 3 + 1] === other || F[f * 3 + 2] === other;
        if (has) continue;
        const n0 = normalOf(f, -1, 0, 0, 0);
        const n1 = normalOf(f, v, x, y, z);
        if (n0[0] * n1[0] + n0[1] * n1[1] + n0[2] * n1[2] <= 0) flips = true;
      }
      if (flips) break;
    }
    if (flips) continue;
    // b some em a
    P[a * 3] = x;
    P[a * 3 + 1] = y;
    P[a * 3 + 2] = z;
    for (let k = 0; k < 10; k++) Q[a * 10 + k] += Q[b * 10 + k];
    weight[a] = Math.max(weight[a], weight[b]);
    removed[b] = 1;
    for (const f of vf[b]) {
      if (!alive[f]) continue;
      const hasA = F[f * 3] === a || F[f * 3 + 1] === a || F[f * 3 + 2] === a;
      if (hasA) {
        alive[f] = 0;
        faces--;
        continue;
      }
      for (let e = 0; e < 3; e++) if (F[f * 3 + e] === b) F[f * 3 + e] = a;
      vf[a].push(f);
    }
    vf[a] = vf[a].filter((f) => alive[f]);
    stamp[a]++;
    const near = new Set<number>();
    for (const f of vf[a]) for (let e = 0; e < 3; e++) if (F[f * 3 + e] !== a) near.add(F[f * 3 + e]);
    for (const n of near) push(Math.min(a, n), Math.max(a, n));
  }
  const map = new Int32Array(nv).fill(-1);
  const pos: number[] = [];
  const idx: number[] = [];
  for (let f = 0; f < nf; f++) {
    if (!alive[f]) continue;
    for (let e = 0; e < 3; e++) {
      const v = F[f * 3 + e];
      if (map[v] < 0) {
        map[v] = pos.length / 3;
        pos.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]);
      }
      idx.push(map[v]);
    }
  }
  return { positions: new Float32Array(pos), indices: new Uint32Array(idx) };
}

/**
 * Normais pelo gradiente do campo; com `project`, antes projeta cada vértice na superfície (1 passo de Newton).
 * Depois de simplificar, não projete: o empurrão em triângulos grandes dobra alguns ao contrário (marquinhas).
 */
export function settle(field: Field, positions: Float32Array, eps: number, project = false): Float32Array {
  const normals = new Float32Array(positions.length);
  const g = (x: number, y: number, z: number): Vec3 => {
    const gx = field(x + eps, y, z) - field(x - eps, y, z);
    const gy = field(x, y + eps, z) - field(x, y - eps, z);
    const gz = field(x, y, z + eps) - field(x, y, z - eps);
    const l = Math.hypot(gx, gy, gz) || 1;
    return [gx / l, gy / l, gz / l];
  };
  for (let v = 0; v < positions.length; v += 3) {
    let x = positions[v];
    let y = positions[v + 1];
    let z = positions[v + 2];
    let n = g(x, y, z);
    if (project) {
      const d = field(x, y, z);
      x -= n[0] * d;
      y -= n[1] * d;
      z -= n[2] * d;
      n = g(x, y, z);
    }
    positions[v] = x;
    positions[v + 1] = y;
    positions[v + 2] = z;
    normals[v] = n[0];
    normals[v + 1] = n[1];
    normals[v + 2] = n[2];
  }
  return normals;
}

/**
 * Vira os triângulos cuja normal geométrica contraria a média das normais dos vértices (a simplificação deixa uns
 * poucos ao contrário). Mexe só na ordem dos índices.
 */
export function orient(positions: Float32Array, normals: Float32Array, indices: Uint32Array): number {
  let flipped = 0;
  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t] * 3;
    const b = indices[t + 1] * 3;
    const c = indices[t + 2] * 3;
    const ux = positions[b] - positions[a];
    const uy = positions[b + 1] - positions[a + 1];
    const uz = positions[b + 2] - positions[a + 2];
    const wx = positions[c] - positions[a];
    const wy = positions[c + 1] - positions[a + 1];
    const wz = positions[c + 2] - positions[a + 2];
    const nx = uy * wz - uz * wy;
    const ny = uz * wx - ux * wz;
    const nz = ux * wy - uy * wx;
    const mx = normals[a] + normals[b] + normals[c];
    const my = normals[a + 1] + normals[b + 1] + normals[c + 1];
    const mz = normals[a + 2] + normals[b + 2] + normals[c + 2];
    if (nx * mx + ny * my + nz * mz < 0) {
      const tmp = indices[t + 1];
      indices[t + 1] = indices[t + 2];
      indices[t + 2] = tmp;
      flipped++;
    }
  }
  return flipped;
}
