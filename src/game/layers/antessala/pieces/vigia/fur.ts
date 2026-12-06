import type * as THREE from "three";
import { mulberry, type Draw } from "../../../../render/paint";
import { coatColor, coatLength, type DogBody } from "./body";
import type { V3 } from "./skeleton";

/**
 * Pelo do Vigia em cartões (T1): tiras finas com transparência, semeadas na pele com densidade maior onde o pelo é
 * longo (peito, atrás das coxas, rabo), deitadas no fluxo do pelo (para trás e para baixo no tronco, para baixo nas
 * pernas). Cada cartão tem 2 segmentos (4 triângulos), a normal da pele (a luz não achata o pelo), a cor da região e
 * os pesos de pele do vértice mais próximo: o pelo acompanha o corpo sem simulação. Determinístico pela semente.
 */

export type FurOptions = { seed: number; cards: number; maxLength: number };
export type DogFur = {
  geometry: THREE.BufferGeometry;
  triangles: number;
  /** Raiz de cada cartão (3 por cartão) e o comprimento dele, para teste e medição. */
  roots: Float32Array;
  lengths: Float32Array;
};

const DEFAULTS: FurOptions = { seed: 0x5167, cards: 1500, maxLength: 0.055 };
const BLACK: V3 = [0.03, 0.03, 0.035];
const TAN: V3 = [0.42, 0.21, 0.08];
/** À frente do stop (focinho) o pelo é curto demais para cartão. */
const MUZZLE_Z = 0.535;
const EYE: V3 = [0.035, 0.672, 0.528];

const cross = (a: V3, b: V3): [number, number, number] => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): [number, number, number] => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

export function buildFur(T: typeof THREE, body: DogBody, opts: Partial<FurOptions> = {}): DogFur {
  const o = { ...DEFAULTS, ...opts };
  const rnd = mulberry(o.seed);
  const g = body.geometry;
  const pos = g.attributes.position;
  const nor = g.attributes.normal;
  const col = g.attributes.color;
  const si = g.attributes.skinIndex;
  const sw = g.attributes.skinWeight;
  const idx = g.index as THREE.BufferAttribute;
  const P = (i: number): V3 => [pos.getX(i), pos.getY(i), pos.getZ(i)];
  const N = (i: number): V3 => [nor.getX(i), nor.getY(i), nor.getZ(i)];
  // só a pelagem (preto ou caramelo): olhos, dentes, língua, trufa e coleira têm outra cor de vértice
  const isCoat = (i: number) => {
    const r = col.getX(i);
    return i < body.symmetric && (Math.abs(r - BLACK[0]) < 1e-4 || Math.abs(r - TAN[0]) < 1e-4);
  };

  // --- triângulos onde pode nascer pelo, com peso = área × (0,35 + comprimento)
  const tris: { a: number; b: number; c: number; acc: number }[] = [];
  let total = 0;
  for (let t = 0; t < body.keyRange.start; t += 3) {
    const a = idx.getX(t);
    const b = idx.getX(t + 1);
    const c = idx.getX(t + 2);
    if (!isCoat(a) || !isCoat(b) || !isCoat(c)) continue;
    const pa = P(a);
    const pb = P(b);
    const pc = P(c);
    const mid: V3 = [(pa[0] + pb[0] + pc[0]) / 3, (pa[1] + pb[1] + pc[1]) / 3, (pa[2] + pb[2] + pc[2]) / 3];
    if (Math.max(pa[2], pb[2], pc[2]) > MUZZLE_Z) continue;
    if (Math.hypot(Math.abs(mid[0]) - EYE[0], mid[1] - EYE[1], mid[2] - EYE[2]) < 0.03) continue;
    const area = Math.hypot(...cross([pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]], [pc[0] - pa[0], pc[1] - pa[1], pc[2] - pa[2]])) / 2;
    total += area * (0.35 + coatLength(mid));
    tris.push({ a, b, c, acc: total });
  }

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const skinIndex: number[] = [];
  const skinWeight: number[] = [];
  const index: number[] = [];
  const roots = new Float32Array(o.cards * 3);
  const lengths = new Float32Array(o.cards);

  for (let k = 0; k < o.cards; k++) {
    // triângulo pelo peso acumulado (busca binária), ponto uniforme dentro dele
    const want = rnd() * total;
    let lo = 0;
    let hi = tris.length - 1;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (tris[m].acc < want) lo = m + 1;
      else hi = m;
    }
    const tri = tris[lo];
    const s = Math.sqrt(rnd());
    const w0 = 1 - s;
    const w1 = rnd() * s;
    const w2 = 1 - w0 - w1;
    const pa = P(tri.a);
    const pb = P(tri.b);
    const pc = P(tri.c);
    const p: V3 = [pa[0] * w0 + pb[0] * w1 + pc[0] * w2, pa[1] * w0 + pb[1] * w1 + pc[1] * w2, pa[2] * w0 + pb[2] * w1 + pc[2] * w2];
    const na = N(tri.a);
    const nb = N(tri.b);
    const nc = N(tri.c);
    const n = norm([na[0] * w0 + nb[0] * w1 + nc[0] * w2, na[1] * w0 + nb[1] * w1 + nc[1] * w2, na[2] * w0 + nb[2] * w1 + nc[2] * w2]);
    const nearest = w0 >= w1 && w0 >= w2 ? tri.a : w1 >= w2 ? tri.b : tri.c;

    // fluxo do pelo: para trás e para baixo no tronco, para baixo nas pernas; deitado no plano da pele, com desvio de ±18°
    const flow: V3 = p[1] < 0.3 ? [0, -1, -0.15] : [0, -0.5, -0.85];
    const d = flow[0] * n[0] + flow[1] * n[1] + flow[2] * n[2];
    let f = norm([flow[0] - n[0] * d, flow[1] - n[1] * d, flow[2] - n[2] * d]);
    const side0 = norm(cross(n, f));
    const jitter = (rnd() - 0.5) * 0.63;
    f = norm([f[0] * Math.cos(jitter) + side0[0] * Math.sin(jitter), f[1] * Math.cos(jitter) + side0[1] * Math.sin(jitter), f[2] * Math.cos(jitter) + side0[2] * Math.sin(jitter)]);
    const side = norm(cross(n, f));
    const L = o.maxLength * coatLength(p) * (0.7 + rnd() * 0.4);
    const width = Math.max(0.006, L * 0.45);
    roots.set(p, k * 3);
    lengths[k] = L;

    const tint = 0.92 + rnd() * 0.16;
    const base = coatColor(p) === "caramelo" ? TAN : BLACK;
    const tuft = Math.floor(rnd() * 4);
    const u0 = (tuft % 2) * 0.5;
    const v0 = Math.floor(tuft / 2) * 0.5;
    const first = positions.length / 3;
    // três fileiras: raiz na pele, meio levantado, ponta caindo no fluxo
    const rows: [number, number, number][] = [
      [0, 0, 1],
      [0.5, 0.32, 0.9],
      [1, 0.38, 0.35],
    ];
    rows.forEach(([along, lift, wide], r) => {
      for (const sgn of [-1, 1]) {
        positions.push(
          p[0] + f[0] * L * along + n[0] * L * lift + side[0] * width * 0.5 * wide * sgn,
          p[1] + f[1] * L * along + n[1] * L * lift + side[1] * width * 0.5 * wide * sgn,
          p[2] + f[2] * L * along + n[2] * L * lift + side[2] * width * 0.5 * wide * sgn,
        );
        normals.push(n[0], n[1], n[2]);
        uvs.push(u0 + (sgn < 0 ? 0 : 0.5), v0 + (r / 2) * 0.5);
        colors.push(base[0] * tint, base[1] * tint, base[2] * tint);
        skinIndex.push(si.getX(nearest), si.getY(nearest), 0, 0);
        skinWeight.push(sw.getX(nearest), sw.getY(nearest), 0, 0);
      }
    });
    for (let r = 0; r < 2; r++) {
      const a = first + r * 2;
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }

  const out = new T.BufferGeometry();
  out.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  out.setAttribute("normal", new T.Float32BufferAttribute(normals, 3));
  out.setAttribute("uv", new T.Float32BufferAttribute(uvs, 2));
  out.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  out.setAttribute("skinIndex", new T.Uint16BufferAttribute(skinIndex, 4));
  out.setAttribute("skinWeight", new T.Float32BufferAttribute(skinWeight, 4));
  out.setIndex(index);
  return { geometry: out, triangles: index.length / 3, roots, lengths };
}

/** Atlas 2 × 2 de tufos: fios finos que afinam na ponta, brancos com alfa (a cor vem do vértice). */
export const drawFurStrands: Draw = (g, w, h) => {
  const rnd = mulberry(0xf00d);
  g.clearRect(0, 0, w, h);
  for (let t = 0; t < 4; t++) {
    const x0 = (t % 2) * (w / 2);
    const y0 = Math.floor(t / 2) * (h / 2);
    for (let i = 0; i < 46; i++) {
      // a raiz fica embaixo do quadrante (v = 0 é a raiz), a ponta em cima
      const bx = x0 + (0.08 + rnd() * 0.84) * (w / 2);
      const tip = (0.45 + rnd() * 0.5) * (h / 2);
      const lean = (rnd() - 0.5) * 0.22 * (w / 2);
      const grd = g.createLinearGradient(bx, y0 + h / 2, bx + lean, y0 + h / 2 - tip);
      const shade = 200 + Math.floor(rnd() * 55);
      grd.addColorStop(0, `rgba(${shade},${shade},${shade},1)`);
      grd.addColorStop(0.7, `rgba(${shade},${shade},${shade},0.9)`);
      grd.addColorStop(1, `rgba(${shade},${shade},${shade},0)`);
      g.strokeStyle = grd;
      g.lineWidth = (0.006 + rnd() * 0.01) * w;
      g.lineCap = "round";
      g.beginPath();
      g.moveTo(bx, y0 + h / 2);
      g.quadraticCurveTo(bx + lean * 0.3, y0 + h / 2 - tip * 0.6, bx + lean, y0 + h / 2 - tip);
      g.stroke();
    }
  }
};
