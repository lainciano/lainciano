import { ellipsoid, noise3, polygonize, roundCone, settle, simplify, skinWeight, smax, smin, v3, type Field, type Part, type Vec3 } from "./sculpt";

/**
 * A mão esculpida (F4, 06/12): uma superfície contínua só (palma, dedos, polegar, pulso), feita de cones
 * arredondados por falange e massas da palma (tenar, hipotenar, metacarpos), fundida por `smin`, com o detalhe
 * fino no campo: unha com cutícula e dobras laterais, almofadas das pontas, nós no dorso com rugas, vincos de
 * flexão nas juntas e na base dos dedos, tendões no dorso. Poligonizada a ~0,7 mm por "surface nets"; as normais vêm
 * do gradiente do campo (o vinco aparece na luz mesmo menor que a célula). A cor (pele, unha, rubor das juntas e
 * pontas, veias) e a oclusão de cavidade vão por vértice. Pura: `hands.ts` monta ossos, malha e material.
 */

/** Um trecho de dedo entre duas juntas, no espaço da malha, na pose de ligação. */
export type Seg = { a: Vec3; b: Vec3; ra: number; rb: number; dorsal: Vec3; bone: number };
/** Um dedo (ou o polegar): falanges da base à ponta; a última leva unha e almofada. */
export type Digit = { segs: Seg[]; cls: number; nail: number; knuckle: number };
/** Massa da palma: elipsoide num referencial (eixos unitários). */
export type Blob = { c: Vec3; ex: Vec3; ey: Vec3; ez: Vec3; r: Vec3; bone: number; cls: number };
/** Tendão/metacarpo no dorso: cone fino que só soma relevo. */
export type Ridge = { a: Vec3; b: Vec3; r: number; bone: number; cls: number };

export type HandSpec = {
  digits: Digit[];
  blobs: Blob[];
  ridges: Ridge[];
  /** Cones da palma e do pulso (fundidos às massas). */
  limbs: Seg[];
  /** Normal do dorso da mão (para tendões e veias). */
  back: Vec3;
  /** Tubo a não atravessar (eixo z): a pele achata nele (mão da lanterna). */
  carve?: { x: number; y: number; r: number };
  /** Osso pai de cada osso (−1 na raiz): só pai e filho dividem peso. */
  parent: (bone: number) => number;
  min: Vec3;
  max: Vec3;
  cell: number;
  /** Triângulos depois da simplificação. */
  triangles: number;
  /** Raiz do ruído da pele. */
  seed: number;
};

export type SculptedHand = {
  positions: Float32Array;
  normals: Float32Array;
  colors: Float32Array;
  /** x: unha (0..1), y: oclusão de cavidade (1 aberto). */
  skin: Float32Array;
  skinIndex: Uint16Array;
  skinWeight: Float32Array;
  indices: Uint32Array;
  /** Vértices de cada classe, contíguos (a malha vem ordenada por classe). */
  classes: Map<number, { start: number; count: number }>;
};

type Frame = { o: Vec3; x: Vec3; y: Vec3; z: Vec3; len: number };
const frameOf = (s: Seg): Frame => {
  const x = v3.norm(v3.sub(s.b, s.a));
  const y = v3.ortho(s.dorsal, x);
  return { o: s.a, x, y, z: v3.cross(x, y), len: v3.len(v3.sub(s.b, s.a)) };
};
const local = (f: Frame, x: number, y: number, z: number): Vec3 => {
  const dx = x - f.o[0];
  const dy = y - f.o[1];
  const dz = z - f.o[2];
  return [dx * f.x[0] + dy * f.x[1] + dz * f.x[2], dx * f.y[0] + dy * f.y[1] + dz * f.y[2], dx * f.z[0] + dy * f.z[1] + dz * f.z[2]];
};
const at = (f: Frame, s: number, h: number, w: number): Vec3 => [
  f.o[0] + f.x[0] * s + f.y[0] * h + f.z[0] * w,
  f.o[1] + f.x[1] * s + f.y[1] * h + f.z[1] * w,
  f.o[2] + f.x[2] * s + f.y[2] * h + f.z[2] * w,
];
const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};
const gauss = (x: number, w: number) => Math.exp(-(x * x) / (w * w));

/** Esfera que contém pontos com folga (descarte barato antes de calcular a primitiva). */
type Ball = { c: Vec3; r: number };
const ballOf = (pts: Vec3[], pad: number): Ball => {
  const c = v3.scale(pts.reduce((s, p) => v3.add(s, p), [0, 0, 0] as Vec3), 1 / pts.length);
  return { c, r: Math.max(...pts.map((p) => v3.len(v3.sub(p, c)))) + pad };
};
const lower = (b: Ball, x: number, y: number, z: number) => Math.hypot(x - b.c[0], y - b.c[1], z - b.c[2]) - b.r;

/** Falange de seção oval (um pouco mais larga que alta): cone arredondado no referencial dela. */
function phalanx(f: Frame, s: Seg): Field {
  const flat = 0.92;
  const A: Vec3 = [0, 0, 0];
  const B: Vec3 = [f.len, 0, 0];
  return (x, y, z) => {
    const p = local(f, x, y, z);
    return roundCone(p[0], p[1] / flat, p[2], A, B, s.ra, s.rb) * flat;
  };
}

type DigitGeo = { frames: Frame[]; digit: Digit };

/**
 * Relevo fino de um dedo (soma ao campo; negativo levanta): unha (placa com borda, cutícula e dobras), almofada da
 * ponta, nós no dorso com rugas, vincos de flexão na palma de cada junta.
 */
function digitDetail(g: DigitGeo, x: number, y: number, z: number): number {
  let d = 0;
  const { frames, digit } = g;
  const last = frames.length - 1;
  for (let i = 0; i <= last; i++) {
    const f = frames[i];
    const s = digit.segs[i];
    const p = local(f, x, y, z);
    if (p[0] < -0.012 || p[0] > f.len + 0.012) continue;
    const r = s.ra + (s.rb - s.ra) * Math.min(1, Math.max(0, p[0] / f.len));
    if (Math.abs(p[1]) > r * 1.6 || Math.abs(p[2]) > r * 1.6) continue;
    const up = p[1] / r;
    const side = p[2] / r;
    // vinco de flexão na junta de trás (palma): dois riscos na junta do meio, um nas outras
    if (up < 0.1 && i > 0) {
      const lines = i === 1 ? [-0.0009, 0.0007] : [0.0002];
      for (const o of lines) d += 0.00028 * gauss(p[0] - o, 0.00045) * smooth(0.1, -0.5, up) * smooth(1.05, 0.6, Math.abs(side));
    }
    // vinco da base do dedo (onde o dedo encontra a palma)
    if (i === 0 && up < 0.2) d += 0.0003 * gauss(p[0] - 0.006, 0.0007) * smooth(0.2, -0.4, up);
    // rugas do dorso sobre a junta de trás (curvas, como na pele de verdade)
    if (up > 0.2 && i > 0) {
      const sc = p[0] + side * side * 0.0016;
      const win = gauss(sc - 0.0005, 0.0034) * smooth(0.2, 0.75, up) * smooth(0.95, 0.4, Math.abs(side));
      d += 0.00009 * Math.sin((sc / 0.0011) * Math.PI * 2) * win;
    }
    if (i !== last) continue;
    // almofada da ponta (palma): estufa um pouco, no terço da frente
    d -= 0.0007 * gauss(p[0] - f.len * 0.62, f.len * 0.32) * smooth(-0.1, -0.7, up) * smooth(1, 0.3, Math.abs(side));
    // unha: placa do terço de trás até passar um pouco a ponta, no dorso
    const s0 = f.len * 0.4;
    const s1 = f.len + s.rb * 0.55;
    const half = r * 0.62 * (1 - 0.15 * smooth(s0 + 0.004, s0, p[0]));
    if (up > 0) {
      const inProx = p[0] - s0;
      const inSide = half - Math.abs(p[2]);
      const inFree = s1 - p[0];
      const bd = Math.min(inProx, inSide, inFree);
      const plate = smooth(-0.0002, 0.0005, bd) * smooth(0.25, 0.55, up);
      d -= 0.00032 * plate;
      // cutícula e dobras laterais: um sulco estreito na borda de trás e dos lados (não na ponta livre)
      const edge = Math.min(Math.abs(inProx), inProx > -0.001 ? Math.abs(inSide) : 1);
      if (inFree > 0.0015) d += 0.0002 * gauss(edge, 0.00032) * smooth(0.15, 0.45, up);
      // dobra de pele sobre a cutícula (eponíquio): levanta logo atrás do sulco
      d -= 0.00012 * gauss(inProx + 0.0009, 0.0005) * smooth(0, 0.002, inSide + 0.001) * smooth(0.3, 0.6, up);
    }
  }
  return d;
}

/** Quanto este ponto é unha (0..1), para a cor e a rugosidade. */
function nailMask(g: DigitGeo, x: number, y: number, z: number): number {
  const f = g.frames[g.frames.length - 1];
  const s = g.digit.segs[g.frames.length - 1];
  const p = local(f, x, y, z);
  const r = s.ra + (s.rb - s.ra) * Math.min(1, Math.max(0, p[0] / f.len));
  const up = p[1] / r;
  if (up <= 0) return 0;
  const s0 = f.len * 0.4;
  const s1 = f.len + s.rb * 0.55;
  const half = r * 0.62 * (1 - 0.15 * smooth(s0 + 0.004, s0, p[0]));
  const bd = Math.min(p[0] - s0, half - Math.abs(p[2]), s1 - p[0]);
  return smooth(0, 0.0005, bd) * smooth(0.25, 0.55, up);
}

/** Pele em sRGB 0..1: base morena clara, rubor nas juntas e pontas, palma mais rosada, unha e lúnula, veias. */
const SKIN: Vec3 = [0.74, 0.53, 0.42];
const FLUSH: Vec3 = [0.72, 0.4, 0.34];
const PALM: Vec3 = [0.8, 0.58, 0.5];
const NAIL: Vec3 = [0.82, 0.66, 0.6];
const NAIL_FREE: Vec3 = [0.9, 0.84, 0.76];
const LUNULA: Vec3 = [0.88, 0.76, 0.7];
const VEIN: Vec3 = [0.52, 0.48, 0.52];
const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

export function sculptHand(spec: HandSpec): SculptedHand {
  const digits: DigitGeo[] = spec.digits.map((digit) => ({ digit, frames: digit.segs.map(frameOf) }));
  const parts: Part[] = [];
  const digitFields: Field[] = [];
  const digitBalls: Ball[] = [];
  for (const g of digits) {
    const own: Field[] = g.digit.segs.map((s, i) => {
      const f = phalanx(g.frames[i], s);
      parts.push({ bone: s.bone, cls: g.digit.cls, d: f });
      return f;
    });
    // nós no dorso: a cabeça do osso de trás aparece sob a pele na junta
    const knobs: Field[] = g.digit.segs.map((s, i) => {
      const f = g.frames[i];
      const big = i === 0 ? g.digit.knuckle : 0.55;
      const c = at(f, i === 0 ? -s.ra * 0.15 : 0, s.ra * 0.42, 0);
      const r: Vec3 = [s.ra * 0.62 * big, s.ra * 0.42 * big, s.ra * 0.66 * big];
      return (x, y, z) => ellipsoid(x, y, z, c, f.x, f.y, f.z, r);
    });
    const ball = ballOf(g.digit.segs.flatMap((s) => [s.a, s.b]), Math.max(...g.digit.segs.map((s) => s.ra)) * 1.3 + 0.002);
    digitBalls.push(ball);
    digitFields.push((x, y, z) => {
      let d = Infinity;
      for (const f of own) d = smin(d, f(x, y, z), 0.0025);
      for (const k of knobs) d = smin(d, k(x, y, z), 0.004);
      return d;
    });
  }
  const palmParts: { f: Field; ball: Ball; k: number }[] = [];
  const blobFields: Field[] = spec.blobs.map((b) => {
    const f: Field = (x, y, z) => ellipsoid(x, y, z, b.c, b.ex, b.ey, b.ez, b.r);
    parts.push({ bone: b.bone, cls: b.cls, d: f });
    palmParts.push({ f, ball: { c: b.c, r: Math.max(...b.r) }, k: 0.01 });
    return f;
  });
  const limbFields: Field[] = spec.limbs.map((s) => {
    const fr = frameOf(s);
    const f: Field = (x, y, z) => {
      const p = local(fr, x, y, z);
      // pulso e palma achatados: mais largos que grossos
      return roundCone(p[0], p[1] / 0.72, p[2], [0, 0, 0], [fr.len, 0, 0], s.ra, s.rb) * 0.72;
    };
    parts.push({ bone: s.bone, cls: 0, d: f });
    palmParts.unshift({ f, ball: ballOf([s.a, s.b], Math.max(s.ra, s.rb)), k: 0.012 });
    return f;
  });
  for (const r of spec.ridges) palmParts.push({ f: (x, y, z) => roundCone(x, y, z, r.a, r.b, r.r, r.r * 0.8), ball: ballOf([r.a, r.b], r.r), k: 0.006 });
  void blobFields;
  void limbFields;

  const palm: Field = (x, y, z) => {
    let d = Infinity;
    for (const p of palmParts) {
      if (lower(p.ball, x, y, z) > d + p.k) continue;
      d = smin(d, p.f(x, y, z), p.k);
    }
    return d;
  };

  const base: Field = (x, y, z) => {
    const p = palm(x, y, z);
    let d = Infinity;
    // cada dedo funde com a palma, mas dois dedos só se encostam (sem membrana entre eles)
    d = p;
    for (let i = 0; i < digitFields.length; i++) {
      if (lower(digitBalls[i], x, y, z) > Math.min(d, p) + 0.009) continue;
      d = Math.min(d, smin(p, digitFields[i](x, y, z), 0.009));
    }
    return d;
  };

  const carve = spec.carve;
  const n = spec.seed;
  const field: Field = (x, y, z) => {
    let d = base(x, y, z);
    if (d > 0.004) return d;
    for (let i = 0; i < digits.length; i++) if (lower(digitBalls[i], x, y, z) < 0.003) d += digitDetail(digits[i], x, y, z);
    // poros grossos e irregularidade da pele (sub-milímetro, aparece só na luz)
    d += 0.00004 * noise3(x * 1400 + n, y * 1400, z * 1400);
    if (carve) d = smax(d, -(Math.hypot(x - carve.x, y - carve.y) - carve.r), 0.0018);
    return d;
  };

  const T0 = performance.now();
  const raw = polygonize(field, { min: spec.min, max: spec.max, cell: spec.cell, raw: true });
  // detalhe fino (unha, ponta, nós) segura mais vértices; o resto da palma e do pulso simplifica
  const keep = (x: number, y: number, z: number) => {
    let k = 0;
    for (const g of digits) {
      const last = g.frames.length - 1;
      const f = g.frames[last];
      const p = local(f, x, y, z);
      if (p[0] > f.len * 0.25) k = Math.max(k, 0.6 + 0.4 * nailMask(g, x, y, z));
      for (let i = 1; i <= last; i++) k = Math.max(k, 0.35 * gauss(v3.len(v3.sub([x, y, z], g.digit.segs[i].a)), 0.006));
    }
    return k;
  };
  const T1 = performance.now();
  const simple = simplify(raw.positions, raw.indices, spec.triangles, keep);
  const T2 = performance.now();
  const mesh = { positions: simple.positions, normals: settle(field, simple.positions, spec.cell * 0.18), indices: simple.indices };
  const count = mesh.positions.length / 3;
  const T3 = performance.now();

  // pesos, classe, cor e oclusão por vértice
  const linked = (a: number, b: number) => spec.parent(a) === b || spec.parent(b) === a;
  const cls = new Int32Array(count);
  const si = new Uint16Array(count * 4);
  const sw = new Float32Array(count * 4);
  const col = new Float32Array(count * 3);
  const skin = new Float32Array(count * 2);
  for (let v = 0; v < count; v++) {
    const x = mesh.positions[v * 3];
    const y = mesh.positions[v * 3 + 1];
    const z = mesh.positions[v * 3 + 2];
    const nx = mesh.normals[v * 3];
    const ny = mesh.normals[v * 3 + 1];
    const nz = mesh.normals[v * 3 + 2];
    const w = skinWeight(parts, linked, 0.006, x, y, z);
    cls[v] = w.cls;
    si[v * 4] = w.a;
    si[v * 4 + 1] = w.b;
    sw[v * 4] = 1 - w.wb;
    sw[v * 4 + 1] = w.wb;
    // cavidade: o campo a 1,5 e 5 mm para fora da superfície (perto de outra parte = fechado)
    let ao = 1;
    for (const h of [0.0015, 0.005]) ao *= Math.min(1, Math.max(0.15, base(x + nx * h, y + ny * h, z + nz * h) / h)) ** 0.6;
    let nail = 0;
    let flush = 0;
    let volar = 0;
    for (const g of digits) {
      nail = Math.max(nail, nailMask(g, x, y, z));
      const fl = g.frames[g.frames.length - 1];
      const sl = g.digit.segs[g.frames.length - 1];
      const tip = at(fl, fl.len, 0, 0);
      flush = Math.max(flush, gauss(v3.len(v3.sub([x, y, z], tip)), sl.rb * 2.4) * 0.8);
      for (let i = 0; i < g.frames.length; i++) {
        const f = g.frames[i];
        const s = g.digit.segs[i];
        const p = local(f, x, y, z);
        if (p[0] < -0.004 || p[0] > f.len + 0.004) continue;
        const rr = Math.hypot(p[1], p[2]);
        if (rr > s.ra * 1.5) continue;
        // rubor no dorso das juntas; palma dos dedos mais rosada
        flush = Math.max(flush, gauss(p[0], 0.0045) * smooth(0.2, 0.8, p[1] / s.ra) * 0.7);
        volar = Math.max(volar, smooth(0.1, -0.7, p[1] / s.ra));
      }
    }
    const back = Math.max(0, nx * spec.back[0] + ny * spec.back[1] + nz * spec.back[2]);
    const mottle = noise3(x * 260 + n, y * 260, z * 260) * 0.5 + noise3(x * 90, y * 90 + n, z * 90) * 0.5;
    let c: Vec3 = v3.lerp(SKIN, PALM, volar * 0.8 + (1 - back) * 0.25 * (1 - nail));
    c = v3.lerp(c, FLUSH, Math.min(1, flush) * 0.55);
    // veias do dorso: faixas finas e azuladas, bem sutis
    const vein = Math.max(0, 1 - Math.abs(noise3(x * 120 + 7, y * 120, z * 120 - n)) * 9) * back * (1 - volar) * smooth(0.0, 0.5, 1 - flush);
    c = v3.lerp(c, VEIN, vein * 0.22);
    c = v3.scale(c, 1 + mottle * 0.06);
    if (nail > 0) {
      const g = digits.reduce((best, d) => (nailMask(d, x, y, z) > nailMask(best, x, y, z) ? d : best), digits[0]);
      const f = g.frames[g.frames.length - 1];
      const s = g.digit.segs[g.frames.length - 1];
      const p = local(f, x, y, z);
      const u = (p[0] - f.len * 0.4) / (f.len * 0.6 + s.rb * 0.55);
      let nc = NAIL;
      nc = v3.lerp(nc, LUNULA, smooth(0.2, 0.05, u) * smooth(0.6, 0.2, Math.abs(p[2]) / (s.rb * 0.62)));
      nc = v3.lerp(nc, NAIL_FREE, smooth(0.86, 0.95, u));
      c = v3.lerp(c, nc, nail);
    }
    c = v3.scale(c, 0.55 + 0.45 * ao);
    col[v * 3] = toLinear(Math.min(1, c[0]));
    col[v * 3 + 1] = toLinear(Math.min(1, c[1]));
    col[v * 3 + 2] = toLinear(Math.min(1, c[2]));
    skin[v * 2] = nail;
    skin[v * 2 + 1] = ao;
  }

  (globalThis as Record<string, unknown>).__sculptTime = [T1 - T0, T2 - T1, T3 - T2, performance.now() - T3, raw.positions.length / 3];
  // ordem por classe (os testes e a seleção dos dedos e do polegar leem trechos contíguos)
  const order = Array.from({ length: count }, (_, i) => i).sort((a, b) => cls[a] - cls[b] || a - b);
  const remap = new Uint32Array(count);
  order.forEach((old, i) => (remap[old] = i));
  const take = (src: ArrayLike<number>, k: number, Out: Float32ArrayConstructor | Uint16ArrayConstructor) => {
    const out = new Out(count * k);
    for (let i = 0; i < count; i++) for (let j = 0; j < k; j++) out[i * k + j] = src[order[i] * k + j];
    return out;
  };
  const classes = new Map<number, { start: number; count: number }>();
  order.forEach((old, i) => {
    const c = cls[old];
    const r = classes.get(c);
    if (r) r.count++;
    else classes.set(c, { start: i, count: 1 });
  });
  const indices = new Uint32Array(mesh.indices.length);
  for (let i = 0; i < indices.length; i++) indices[i] = remap[mesh.indices[i]];
  return {
    positions: take(mesh.positions, 3, Float32Array) as Float32Array,
    normals: take(mesh.normals, 3, Float32Array) as Float32Array,
    colors: take(col, 3, Float32Array) as Float32Array,
    skin: take(skin, 2, Float32Array) as Float32Array,
    skinIndex: take(si, 4, Uint16Array) as Uint16Array,
    skinWeight: take(sw, 4, Float32Array) as Float32Array,
    indices,
    classes,
  };
}
