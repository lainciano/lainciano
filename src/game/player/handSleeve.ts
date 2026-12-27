/**
 * Manga da jaqueta (M4): uma superfície só, do forro por dentro da boca, pela bainha enrolada (espessura real), pelo
 * punho e pela manga até o cotovelo, com as dobras de tecido de verdade na geometria: o "sanfonado" de compressão
 * logo acima do punho (anéis que se quebram em losango), o caimento largo no antebraço e a costura (vergão com as
 * duas valas). Pura (só números): `hands.ts` monta a malha. As normais são analíticas (diferença central na
 * superfície deslocada), então não há emenda de sombreado nem facetas.
 *
 * Quadro: eixo +z da boca (z = 0, a frente da bainha) para o cotovelo. Atributo `cloth` por vértice: (arco em m a
 * partir da costura, caminho em m a partir da frente da bainha — negativo no forro —, cavidade 0..1 no fundo das
 * dobras). O shader do tecido (`clothMaterial.ts`) desenha a sarja, os pontos da costura e o desgaste com eles.
 */

export type SleeveSpec = {
  /** Raio do forro, por dentro da boca (m): folga para o pulso. */
  lining: number;
  /** Espessura da bainha (m). */
  hem: number;
  /** Quanto o forro entra pela boca (m). */
  liningDepth: number;
  /** Raio de fora do punho no começo e no fim. */
  cuff: readonly [number, number];
  /** Comprimento do punho (m, desde a frente da bainha). */
  cuffLen: number;
  /** Raio na ponta do cotovelo. */
  endR: number;
  /** Comprimento total (m, da frente da bainha ao cotovelo). */
  len: number;
  /** Seção oval: > 1 mais larga em x que em y. */
  oval: number;
  /** Ângulo da costura (rad, no plano xy). */
  seam: number;
  seed: number;
  /** Gomos em volta. */
  around: number;
};

export type SleeveMesh = {
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  cloth: Float32Array;
  indices: Uint32Array;
  rows: number;
};

type Row = { r: number; z: number; path: number; fold: number };

const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};
const gauss = (x: number, w: number) => Math.exp(-(x * x) / (w * w));

/** O perfil (raio, z) da boca ao cotovelo, com o caminho percorrido e o peso das dobras em cada linha. */
function profile(s: SleeveSpec): Row[] {
  const rows: { r: number; z: number; fold: number }[] = [];
  const h = s.hem / 2;
  const rc = s.lining + h;
  // forro: de dentro para a boca
  for (let i = 0; i < 5; i++) rows.push({ r: s.lining - 0.0004 * (1 - i / 4), z: s.liningDepth + (h - s.liningDepth) * (i / 4), fold: 0 });
  // bainha enrolada: meia volta do forro para fora
  for (let i = 1; i <= 10; i++) {
    const psi = (Math.PI * i) / 10;
    rows.push({ r: rc - h * Math.cos(psi), z: h - h * Math.sin(psi), fold: 0 });
  }
  // punho: de fora da bainha até o fim do punho (levemente abaulado)
  const r0 = s.lining + s.hem;
  for (let i = 1; i <= 14; i++) {
    const t = i / 14;
    const z = h + (s.cuffLen - h) * t;
    rows.push({ r: r0 + (s.cuff[0] - r0) * smooth(0, 0.15, t) + (s.cuff[1] - s.cuff[0]) * t + 0.0006 * Math.sin(Math.PI * t), z, fold: 0.15 });
  }
  // a beirada do punho sobre a manga: um degrau de 1 mm que volta
  for (let i = 1; i <= 5; i++) {
    const t = i / 5;
    rows.push({ r: s.cuff[1] + 0.0011 * Math.sin(Math.PI * t) - 0.0006 * t, z: s.cuffLen + 0.004 * t, fold: 0.2 });
  }
  // manga: denso perto do punho (as dobras de compressão), mais largo no resto
  const zs = s.cuffLen + 0.004;
  const rs = s.cuff[1] - 0.0006;
  const near = Math.min(0.1, s.len - zs);
  for (let i = 1; i <= 48; i++) rows.push({ r: 0, z: zs + near * (i / 48), fold: 1 });
  for (let i = 1; i <= 30; i++) rows.push({ r: 0, z: zs + near + (s.len - zs - near) * (i / 30), fold: 1 });
  for (const row of rows) if (row.fold === 1) row.r = rs + ((s.endR - rs) * (row.z - zs)) / (s.len - zs);
  // caminho: zero na frente da bainha, negativo no forro
  const out: Row[] = [];
  let path = 0;
  rows.forEach((row, i) => {
    if (i > 0) path += Math.hypot(row.r - rows[i - 1].r, row.z - rows[i - 1].z);
    out.push({ ...row, path });
  });
  const front = out[4 + 5].path;
  for (const row of out) row.path -= front;
  return out;
}

/** Deslocamento radial das dobras (m) e a cavidade (0..1) num ponto da manga (`u` = z desde o começo da manga). */
export function sleeveFold(a: number, u: number, seed: number): { d: number; cav: number } {
  if (u <= 0) return { d: 0, cav: 0 };
  let d = 0;
  let crease = 0;
  // sanfonado de compressão: anéis tortos, cada um com a vala logo atrás, quebrando em losango
  for (let k = 0; k < 4; k++) {
    const zk = 0.009 + k * 0.019 + 0.0045 * Math.sin(a + k * 1.9 + seed);
    const amp = 0.0034 * (1 - 0.18 * k) * (0.5 + 0.5 * Math.sin(2 * a + k * 1.7 + seed * 0.7));
    const bulge = amp * gauss(u - zk, 0.0052);
    const valley = 0.5 * amp * gauss(u - zk - 0.0085, 0.0026);
    d += bulge - valley;
    crease += valley / 0.0017;
  }
  const comp = smooth(0, 0.012, u) * smooth(0.13, 0.07, u);
  const diamond = 0.0011 * Math.sin(3 * a + u * 140 + seed) * Math.sin(2 * a - u * 90 + seed * 0.3) * comp;
  // caimento largo no antebraço
  const drape = (0.0022 * Math.sin(2 * a + u * 16 + seed) + 0.0011 * Math.sin(5 * a - u * 30 + 1.3 + seed)) * smooth(0.04, 0.12, u);
  d = d * smooth(0, 0.006, u) + diamond + drape;
  crease += Math.max(0, -diamond) / 0.0011 + Math.max(0, -drape) / 0.0033;
  return { d, cav: Math.min(1, crease * 0.6) };
}

/** Vergão da costura (m): o cordão no meio e uma vala rasa de cada lado. `s` = arco até a costura (m). */
export const seamRidge = (s: number) => 0.0005 * gauss(s, 0.0017) - 0.00022 * gauss(Math.abs(s) - 0.0032, 0.0012);

export function sleeveSurface(s: SleeveSpec): SleeveMesh {
  const rows = profile(s);
  const n = s.around;
  const zs = s.cuffLen + 0.004;
  const R = rows.length;
  const cols = n + 1;
  const positions = new Float32Array(R * cols * 3);
  const normals = new Float32Array(R * cols * 3);
  const uvs = new Float32Array(R * cols * 2);
  const cloth = new Float32Array(R * cols * 3);
  const point = (row: Row, a: number, out: number[]) => {
    const u = row.z - zs;
    const f = row.fold === 1 ? sleeveFold(a, u, s.seed) : { d: 0, cav: 0 };
    // costura: só na parte de fora (punho e manga), não no forro
    let da = a - s.seam;
    da = Math.atan2(Math.sin(da), Math.cos(da));
    const seam = row.path > s.hem ? seamRidge(da * row.r) * smooth(s.hem, s.hem + 0.004, row.path) : 0;
    // o punho é mais duro: só uma ondulação leve
    const soft = row.fold > 0 && row.fold < 1 ? 0.0003 * Math.sin(3 * a + s.seed) : 0;
    const r = row.r + f.d + seam + soft;
    out[0] = Math.cos(a) * r * s.oval;
    out[1] = (Math.sin(a) * r) / s.oval;
    out[2] = row.z;
    return f.cav;
  };
  const p = [0, 0, 0];
  const pa = [0, 0, 0];
  const pb = [0, 0, 0];
  const qa = [0, 0, 0];
  const qb = [0, 0, 0];
  const eps = 1e-4;
  for (let j = 0; j < R; j++) {
    const row = rows[j];
    const prev = rows[Math.max(0, j - 1)];
    const next = rows[Math.min(R - 1, j + 1)];
    for (let i = 0; i <= n; i++) {
      // a emenda da malha (i = 0 e i = n) fica do lado oposto à costura
      const a = s.seam + Math.PI + (2 * Math.PI * i) / n;
      const cav = point(row, a, p);
      point(row, a - eps, pa);
      point(row, a + eps, pb);
      point(prev, a, qa);
      point(next, a, qb);
      const ux = pb[0] - pa[0];
      const uy = pb[1] - pa[1];
      const uz = pb[2] - pa[2];
      const vx = qb[0] - qa[0];
      const vy = qb[1] - qa[1];
      const vz = qb[2] - qa[2];
      let nx = uy * vz - uz * vy;
      let ny = uz * vx - ux * vz;
      let nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l;
      ny /= l;
      nz /= l;
      const k = j * cols + i;
      positions.set(p, k * 3);
      normals.set([nx, ny, nz], k * 3);
      uvs[k * 2] = i / n;
      uvs[k * 2 + 1] = j / (R - 1);
      cloth[k * 3] = (((2 * Math.PI * i) / n - Math.PI) * row.r) * 1;
      cloth[k * 3 + 1] = row.path;
      cloth[k * 3 + 2] = cav;
    }
  }
  const indices = new Uint32Array((R - 1) * n * 6);
  let o = 0;
  for (let j = 0; j < R - 1; j++)
    for (let i = 0; i < n; i++) {
      const a = j * cols + i;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      indices.set([a, b, c, b, d, c], o);
      o += 6;
    }
  return { positions, normals, uvs, cloth, indices, rows: R };
}
