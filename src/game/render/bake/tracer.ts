import * as THREE from "three";
import { MeshBVH } from "three-mesh-bvh";
import { mulberry } from "../paint";
import type { Emitter, RoomLight, V3 } from "../light/spec";
import { emitterArea, emitterPower } from "../light/spec";
import { cosineHemisphere, luminance, pointInTriangle, pointOnSphere, powerHeuristic, type Vec } from "./sampling";

/**
 * Traçador de caminhos do assador (spec do transplante §3.3). Calcula a irradiância difusa que chega a cada
 * receptor (um vértice: posição e normal), separada por grupo de luz. Só superfícies difusas (albedo por triângulo).
 * Em cada vértice do caminho: amostragem direta de um emissor escolhido pela potência (próximo evento) e um raio com
 * peso de cosseno; os dois se juntam pelo MIS (heurística de potência). Emissores não estão no BVH: são lâminas que
 * emitem de um lado e deixam passar luz (a fornalha fecha a conta de energia assim). Roleta russa depois do 3º rebote.
 * Desenho inspirado no `room-at-dawn` (Leon Lin, MIT; ver `src/game/CREDITS.md`), reescrito aqui.
 */

export type BakeGeometry = { positions: Float32Array; indices: Uint32Array; albedo: Float32Array /* rgb por triângulo, linear */ };
export type Receivers = { positions: Float32Array; normals: Float32Array };
/** `directSamples`: amostras do emissor no primeiro vértice (a penumbra da luz direta), por caminho; padrão 1. */
export type TraceOptions = { samples: number; bounces: number; seed: number; from?: number; to?: number; directSamples?: number };
/** `direct`: só a luz que chega direto dos emissores (sem rebote); a coleta final suaviza só o resto. */
export type TraceResult = {
  A: Float32Array;
  B: Float32Array;
  dirA: Float32Array;
  dirB: Float32Array;
  S: Float32Array;
  direct?: { A: Float32Array; B: Float32Array; S: Float32Array };
};

/** Deslocamento do ponto de partida ao longo da normal. */
const OFFSET = 0.001;
/** Folga do raio de sombra antes do ponto amostrado no emissor. */
const SHADOW_SLACK = 0.002;

export function buildBvh(geo: BakeGeometry): unknown {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(geo.positions, 3));
  g.setIndex(new THREE.BufferAttribute(geo.indices, 1));
  return new MeshBVH(g);
}

type Prepared = {
  e: Emitter;
  bucket: number; // 0 = A, 1 = B, 2..5 = secundários
  prob: number;
  area: number;
  tris: { a: Vec; b: Vec; c: Vec; area: number }[];
  normal: Vec; // rect/portal
  twoSided: boolean;
};

const sub = (a: readonly number[], b: readonly number[]): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: readonly number[], b: readonly number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a: Vec): Vec => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

function prepare(light: RoomLight): Prepared[] {
  const out: Prepared[] = [];
  let total = 0;
  for (const e of light.emitters) {
    const p = emitterPower(e);
    const w = luminance(p[0], p[1], p[2]);
    const bucket = e.group === "A" ? 0 : e.group === "B" ? 1 : 2 + e.group;
    const tris: Prepared["tris"] = [];
    let normal: Vec = [0, 1, 0];
    if (e.kind !== "sphere") {
      const [c0, c1, c2, c3] = e.corners.map((c) => [c[0], c[1], c[2]] as Vec);
      normal = norm(cross(sub(c1, c0), sub(c3, c0)));
      for (const [a, b, c] of [[c0, c1, c2], [c0, c2, c3]] as Vec[][]) tris.push({ a, b, c, area: Math.hypot(...cross(sub(b, a), sub(c, a))) / 2 });
    }
    out.push({ e, bucket, prob: w, area: emitterArea(e), tris, normal, twoSided: e.kind === "portal" || (e.kind === "rect" && e.twoSided === true) });
    total += w;
  }
  for (const p of out) p.prob = total > 0 ? p.prob / total : 0;
  return out;
}

/** Interseção raio × triângulo (Möller–Trumbore), lados os dois; devolve t ou −1. */
function hitTri(o: Vec, d: Vec, a: Vec, b: Vec, c: Vec): number {
  const e1 = sub(b, a);
  const e2 = sub(c, a);
  const p = cross(d, e2);
  const det = dot(e1, p);
  if (Math.abs(det) < 1e-12) return -1;
  const inv = 1 / det;
  const s = sub(o, a);
  const u = dot(s, p) * inv;
  if (u < 0 || u > 1) return -1;
  const q = cross(s, e1);
  const v = dot(d, q) * inv;
  if (v < 0 || u + v > 1) return -1;
  const t = dot(e2, q) * inv;
  return t > 1e-6 ? t : -1;
}

/** Interseção com um emissor: distância e o cosseno no emissor (já com o lado certo), ou null. */
function hitEmitter(p: Prepared, o: Vec, d: Vec): { t: number; cosE: number; point: Vec } | null {
  const e = p.e;
  if (e.kind === "sphere") {
    const oc = sub(o, e.center);
    const b = dot(oc, d);
    const c = dot(oc, oc) - e.radius * e.radius;
    const h = b * b - c;
    if (h < 0) return null;
    const sq = Math.sqrt(h);
    let t = -b - sq;
    if (t <= 1e-6) t = -b + sq;
    if (t <= 1e-6) return null;
    const point: Vec = [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t];
    const n = norm(sub(point, e.center));
    const cosE = -dot(n, d);
    return cosE > 0 ? { t, cosE, point } : null;
  }
  let best = -1;
  for (const tri of p.tris) {
    const t = hitTri(o, d, tri.a, tri.b, tri.c);
    if (t > 0 && (best < 0 || t < best)) best = t;
  }
  if (best < 0) return null;
  let cosE = -dot(p.normal, d);
  if (p.twoSided) cosE = Math.abs(cosE);
  if (cosE <= 0) return null;
  return { t: best, cosE, point: [o[0] + d[0] * best, o[1] + d[1] * best, o[2] + d[2] * best] };
}

function radianceOf(e: Emitter, dirOut: Vec): readonly [number, number, number] {
  return e.kind === "portal" ? e.sky(dirOut as unknown as V3) : e.radiance;
}

export function traceIrradiance(geo: BakeGeometry, bvhOpaque: unknown, light: RoomLight, rec: Receivers, o: TraceOptions): TraceResult {
  const bvh = bvhOpaque as MeshBVH;
  const total = rec.positions.length / 3;
  const from = Math.max(0, o.from ?? 0);
  const to = Math.min(total, o.to ?? total);
  const n = Math.max(0, to - from);
  const res: TraceResult = {
    A: new Float32Array(n * 3),
    B: new Float32Array(n * 3),
    dirA: new Float32Array(n * 3),
    dirB: new Float32Array(n * 3),
    S: new Float32Array(n * 4),
    direct: { A: new Float32Array(n * 3), B: new Float32Array(n * 3), S: new Float32Array(n * 4) },
  };
  const ems = prepare(light);
  const secLum = light.secondaryColor.map((c) => luminance(c[0], c[1], c[2]) || 1);
  const ray = new THREE.Ray();
  const dir: Vec = [0, 0, 0];
  const pt: Vec = [0, 0, 0];
  const nrm: Vec = [0, 0, 0];

  // Acumuladores por receptor: rgb por balde (A, B), escalar por secundário, direção ponderada por grupo principal.
  const acc = new Float64Array(6 + 4);
  const direct = new Float64Array(6 + 4);
  const dacc = new Float64Array(6);

  const add = (bucket: number, r: number, g: number, b: number, d: Vec, isDirect = false) => {
    if (!(r >= 0 && g >= 0 && b >= 0) || !Number.isFinite(r + g + b)) return;
    if (isDirect) {
      if (bucket < 2) {
        direct[bucket * 3] += r;
        direct[bucket * 3 + 1] += g;
        direct[bucket * 3 + 2] += b;
      } else direct[6 + bucket - 2] += luminance(r, g, b) / secLum[bucket - 2];
    }
    if (bucket < 2) {
      acc[bucket * 3] += r;
      acc[bucket * 3 + 1] += g;
      acc[bucket * 3 + 2] += b;
      const w = luminance(r, g, b);
      dacc[bucket * 3] += d[0] * w;
      dacc[bucket * 3 + 1] += d[1] * w;
      dacc[bucket * 3 + 2] += d[2] * w;
    } else {
      const k = bucket - 2;
      acc[6 + k] += luminance(r, g, b) / secLum[k];
    }
  };

  for (let i = from; i < to; i++) {
    const p0: Vec = [rec.positions[i * 3], rec.positions[i * 3 + 1], rec.positions[i * 3 + 2]];
    const n0raw: Vec = [rec.normals[i * 3], rec.normals[i * 3 + 1], rec.normals[i * 3 + 2]];
    const out = i - from;
    if (!(Math.hypot(...n0raw) > 1e-8) || ems.length === 0) continue;
    const n0 = norm(n0raw);
    const rng = mulberry((o.seed ^ Math.imul(i, 0x9e3779b1)) >>> 0);
    acc.fill(0);
    direct.fill(0);
    dacc.fill(0);

    for (let s = 0; s < o.samples; s++) {
      let x: Vec = [p0[0] + n0[0] * OFFSET, p0[1] + n0[1] * OFFSET, p0[2] + n0[2] * OFFSET];
      let nx: Vec = n0;
      let tr = 1;
      let tg = 1;
      let tb = 1;
      let first: Vec | null = null;
      for (let depth = 0; depth <= o.bounces; depth++) {
        // --- próximo evento: um emissor pela potência (no 1º vértice, `directSamples` vezes: a penumbra limpa barato)
        const nee = depth === 0 ? Math.max(1, Math.floor(o.directSamples ?? 1)) : 1;
        for (let ns = 0; ns < nee; ns++) {
        const u = rng();
        let pick = ems[ems.length - 1];
        let accP = 0;
        for (const e of ems) {
          accP += e.prob;
          if (u < accP) {
            pick = e;
            break;
          }
        }
        if (pick.prob > 0) {
          let cosE = 0;
          if (pick.e.kind === "sphere") {
            pointOnSphere(pick.e.center, pick.e.radius, rng(), rng(), pt, nrm);
          } else {
            const tri = rng() * pick.area < pick.tris[0].area ? pick.tris[0] : pick.tris[1];
            pointInTriangle(tri.a, tri.b, tri.c, rng(), rng(), pt);
            nrm[0] = pick.normal[0];
            nrm[1] = pick.normal[1];
            nrm[2] = pick.normal[2];
          }
          const d = sub(pt, x);
          const dist = Math.hypot(d[0], d[1], d[2]);
          if (dist > 1e-6) {
            const w: Vec = [d[0] / dist, d[1] / dist, d[2] / dist];
            const cosX = dot(nx, w);
            cosE = -dot(nrm, w);
            if (pick.twoSided) cosE = Math.abs(cosE);
            if (cosX > 0 && cosE > 0) {
              ray.origin.set(x[0], x[1], x[2]);
              ray.direction.set(w[0], w[1], w[2]);
              const blocker = bvh.raycastFirst(ray, THREE.DoubleSide, 0, dist - SHADOW_SLACK);
              if (!blocker) {
                const pdfL = (pick.prob * dist * dist) / (pick.area * cosE);
                const pdfB = cosX / Math.PI;
                const L = radianceOf(pick.e, w);
                const k = ((cosX / pdfL) * powerHeuristic(pdfL, pdfB)) / nee;
                add(pick.bucket, tr * L[0] * k, tg * L[1] * k, tb * L[2] * k, first ?? w, depth === 0);
              }
            }
          }
        }
        }

        // --- raio com peso de cosseno
        const cosX = cosineHemisphere(nx, rng(), rng(), dir);
        if (!(cosX > 0)) break;
        const w: Vec = [dir[0], dir[1], dir[2]];
        const arrive = first ?? w;
        ray.origin.set(x[0], x[1], x[2]);
        ray.direction.set(w[0], w[1], w[2]);
        const hit = bvh.raycastFirst(ray, THREE.DoubleSide, 0, Infinity);
        const tSurf = hit ? hit.distance : Infinity;
        // Emissores na frente da superfície (lâminas transparentes): todos contam, com o peso do MIS.
        const pdfB = cosX / Math.PI;
        for (const e of ems) {
          const h = hitEmitter(e, x, w);
          if (!h || h.t >= tSurf) continue;
          const pdfL = (e.prob * h.t * h.t) / (e.area * h.cosE);
          const L = radianceOf(e.e, w);
          const k = Math.PI * powerHeuristic(pdfB, pdfL);
          add(e.bucket, tr * L[0] * k, tg * L[1] * k, tb * L[2] * k, arrive, depth === 0);
        }
        if (!hit || depth === o.bounces) break;
        if (first === null) first = w;
        const f = hit.faceIndex ?? 0;
        tr *= geo.albedo[f * 3];
        tg *= geo.albedo[f * 3 + 1];
        tb *= geo.albedo[f * 3 + 2];
        if (depth >= 2) {
          const q = Math.min(0.95, Math.max(tr, tg, tb));
          if (rng() >= q) break;
          tr /= q;
          tg /= q;
          tb /= q;
        }
        if (tr + tg + tb <= 0) break;
        const fn = hit.face?.normal;
        let hn: Vec = fn ? [fn.x, fn.y, fn.z] : [-w[0], -w[1], -w[2]];
        if (dot(hn, w) > 0) hn = [-hn[0], -hn[1], -hn[2]];
        const hp = hit.point;
        x = [hp.x + hn[0] * OFFSET, hp.y + hn[1] * OFFSET, hp.z + hn[2] * OFFSET];
        nx = hn;
      }
    }

    const inv = 1 / o.samples;
    for (let c = 0; c < 3; c++) {
      res.A[out * 3 + c] = acc[c] * inv;
      res.B[out * 3 + c] = acc[3 + c] * inv;
    }
    for (let k = 0; k < 4; k++) res.S[out * 4 + k] = acc[6 + k] * inv;
    const dr = res.direct!;
    for (let c = 0; c < 3; c++) {
      dr.A[out * 3 + c] = direct[c] * inv;
      dr.B[out * 3 + c] = direct[3 + c] * inv;
    }
    for (let k = 0; k < 4; k++) dr.S[out * 4 + k] = direct[6 + k] * inv;
    for (let g = 0; g < 2; g++) {
      const v: Vec = [dacc[g * 3], dacc[g * 3 + 1], dacc[g * 3 + 2]];
      const l = Math.hypot(v[0], v[1], v[2]);
      const target = g === 0 ? res.dirA : res.dirB;
      if (l > 0) for (let c = 0; c < 3; c++) target[out * 3 + c] = v[c] / l;
    }
  }
  return res;
}
