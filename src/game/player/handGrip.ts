import { v3, type Vec3 } from "./sculpt";

/**
 * Pegada anatômica da lanterna (F4, 06/12). A pose antiga punha os nós dos quatro dedos numa linha paralela ao
 * tubo e o pulso atrás dela: palma impossível ("toda deformada"). Aqui a mão nasce de proporções reais, no
 * referencial da mão (origem no meio do pulso; X para o polegar, Y para os dedos, Z para a palma), e a lanterna
 * entra como numa pegada de força de verdade: o tubo cruza a palma na diagonal, do hipotenar à base do
 * indicador; cada falange dobra o máximo que der sem atravessar o tubo (a pele encosta, achata e para); o polegar
 * deita ao longo do tubo e a ponta dele marca onde fica o botão. Depois tudo vai para o espaço do `grip`
 * (tubo no eixo z, luz para −z) com um giro em volta do tubo e uma dobra de pulso escolhidos para a mão ler de
 * cima e de trás, como a câmera a vê. Puro.
 */

export type GripParams = {
  /** Ângulo do tubo com a linha dos nós (rad): diagonal da palma. */
  diagonal: number;
  /** Giro em volta do tubo (rad). */
  roll: number;
  /** Dobra do pulso: extensão (para o dorso) e desvio para o lado do mindinho (rad). */
  extension: number;
  deviation: number;
  /** Onde o meio da palma cai no eixo do tubo (z do grip). */
  z0: number;
  /** Onde a polpa do polegar pousa em volta do tubo, a partir da base dele (rad; negativo vai para o dorso). */
  thumbRoll?: number;
};

/**
 * Pegada clássica (retorno do dono 06/12: a de dedos por cima "esquisita"): dorso para cima, polegar deitado no alto do
 * tubo, desvio do pulso no limite natural; o `grip` inteiro gira para o antebraço vir do canto de baixo à direita.
 */
export const GRIP: GripParams = { diagonal: 0.6, roll: 4.6, extension: 0, deviation: 0.7, z0: 0.016, thumbRoll: -0.1 };

export type FingerSize = { r0: number; r1: number; l: readonly number[] };

/** Juntas (MCP) e eixo de flexão de cada dedo no referencial da mão: indicador, médio, anelar, mindinho. */
const MCP: readonly Vec3[] = [
  [0.028, 0.08, 0.0],
  [0.0085, 0.083, -0.002],
  [-0.0105, 0.079, 0.0],
  [-0.027, 0.07, 0.004],
];
/** Os dedos convergem para o tenar ao fechar: o eixo de flexão gira em volta de Z. */
const TILT = [-0.06, 0, 0.07, 0.16];
/** Abertura de cada dedo em repouso (gira a direção em volta de Z). */
const SPREAD = [0.05, 0, -0.04, -0.09];
/** Base do polegar (trapézio-metacarpo), perto do pulso, do lado do polegar e da palma. */
const CMC: Vec3 = [0.024, 0.017, 0.009];
const THUMB = { meta: 0.04, prox: 0.031, dist: 0.026 } as const;
/** Limites de dobra das juntas: MCP, PIP, DIP (rad). */
const MAX_BEND = [1.55, 1.75, 1.25];

export type Phal = { a: Vec3; b: Vec3; dorsal: Vec3 };
export type GripSolution = {
  /** Falanges de cada dedo (base→ponta) e as dobras relativas de cada junta depois da primeira. */
  fingers: { phal: Phal[]; bends: number[] }[];
  thumb: { cmc: Vec3; mcp: Vec3; ip: Vec3; tip: Vec3; nail: Vec3 };
  /** Ponto de contato do polegar na superfície do tubo (o botão) e o ângulo/z dele no tubo. */
  button: { angle: number; z: number };
  wrist: Vec3;
  /** Direção do antebraço (do pulso para o cotovelo). */
  forearm: Vec3;
  /** Referencial da mão no grip: polegar, dedos, palma. */
  hand: { o: Vec3; x: Vec3; y: Vec3; z: Vec3 };
};

const rot = (v: Vec3, k: Vec3, a: number): Vec3 => {
  // Rodrigues
  const c = Math.cos(a);
  const s = Math.sin(a);
  const kv = v3.cross(k, v);
  const kd = v3.dot(k, v) * (1 - c);
  return [v[0] * c + kv[0] * s + k[0] * kd, v[1] * c + kv[1] * s + k[1] * kd, v[2] * c + kv[2] * s + k[2] * kd];
};

/** Distância de um ponto à reta do tubo (ponto `c`, direção `a`). */
const axisDist = (p: Vec3, c: Vec3, a: Vec3) => {
  const d = v3.sub(p, c);
  const t = v3.dot(d, a);
  return v3.len(v3.sub(d, v3.scale(a, t)));
};

export function solveGrip(sizes: readonly FingerSize[], tubeR: number, p: GripParams = GRIP): GripSolution {
  // tubo no referencial da mão: do hipotenar à base do indicador, encostado na palma
  const a: Vec3 = [Math.cos(p.diagonal), Math.sin(p.diagonal), 0];
  const c: Vec3 = [0, 0.056, 0.0125 + tubeR + 0.001];
  const segClear = (p0: Vec3, p1: Vec3, need: number) => {
    for (let i = 0; i <= 8; i++) if (axisDist(v3.lerp(p0, p1, i / 8), c, a) < need) return false;
    return true;
  };

  const fingers = sizes.map((f, i) => {
    const k = rot([1, 0, 0], [0, 0, 1], TILT[i]);
    const d0 = rot([0, 1, 0], [0, 0, 1], SPREAD[i]);
    const back0: Vec3 = [0, 0, -1];
    let at = MCP[i];
    let total = 0;
    const phal: Phal[] = [];
    const bends: number[] = [];
    f.l.forEach((l, j) => {
      const r = f.r0 + ((f.r1 - f.r0) * (j + 0.5)) / 3;
      const need = tubeR + r * 1.16 + 0.0006;
      let bend = 0;
      for (let b = 0; b <= MAX_BEND[j]; b += 0.01) {
        const dir = rot(d0, k, total + b);
        if (!segClear(v3.add(at, v3.scale(dir, l * 0.15)), v3.add(at, v3.scale(dir, l)), need)) break;
        bend = b;
      }
      // a ponta assenta: a última falange encosta inteira (dobra até tocar, não além)
      total += bend;
      if (j > 0) bends.push(bend);
      const dir = rot(d0, k, total);
      const b = v3.add(at, v3.scale(dir, l));
      phal.push({ a: at, b, dorsal: rot(back0, k, total) });
      at = b;
    });
    return { phal, bends };
  });

  // polegar: deitado ao longo do tubo, à frente do indicador, com a polpa na superfície
  const iTip = fingers[0].phal[0].a;
  const sOf = (q: Vec3) => v3.dot(v3.sub(q, c), a);
  const onAxis = (s: number) => v3.add(c, v3.scale(a, s));
  const cmcPerp = v3.norm(v3.sub(v3.sub(CMC, c), v3.scale(a, sOf(CMC))));
  // a polpa pousa um pouco para o dorso em relação à base do polegar
  const surfDir = v3.norm(rot(cmcPerp, a, p.thumbRoll ?? -0.55));
  // a ponta vai longe o bastante para o polegar deitar quase reto no tubo (93 % do comprimento das duas falanges):
  // perto demais, a cadeia sobrava e a junta dobrava para cima, um toco espetado (retorno do dono 06/12)
  const reach = (THUMB.prox + THUMB.dist) * 0.93;
  let sThumb = sOf(iTip);
  let tip: Vec3 = [0, 0, 0];
  let mcp: Vec3 = [0, 0, 0];
  for (let it = 0; it < 8; it++) {
    tip = v3.add(onAxis(sThumb), v3.scale(surfDir, tubeR + 0.0072));
    // o metacarpo do polegar vai rente à palma (não salta para fora): pouco do `cmcPerp`
    const mcpDir = v3.norm(v3.add(v3.scale(v3.norm(v3.sub(tip, CMC)), 0.9), v3.scale(cmcPerp, 0.12)));
    mcp = v3.add(CMC, v3.scale(mcpDir, THUMB.meta));
    sThumb += reach - v3.len(v3.sub(tip, mcp));
  }
  // dois ossos até a ponta; a junta (IP) dobra para fora do tubo
  const toTip = v3.sub(tip, mcp);
  const dist = Math.min(v3.len(toTip), THUMB.prox + THUMB.dist - 1e-4);
  const ax = v3.norm(toTip);
  const cosA = (THUMB.prox ** 2 + dist ** 2 - THUMB.dist ** 2) / (2 * THUMB.prox * dist);
  const out = v3.ortho(surfDir, ax);
  const ip = v3.add(mcp, v3.add(v3.scale(ax, THUMB.prox * cosA), v3.scale(out, THUMB.prox * Math.sqrt(Math.max(0, 1 - cosA * cosA)))));
  const tipFinal = v3.add(mcp, v3.scale(ax, dist));

  // do referencial da mão para o grip: tubo em −z, giro `roll` em volta dele
  const e1: Vec3 = [0, 0, 1];
  const e2 = v3.cross(a, e1);
  const u: Vec3 = [Math.cos(p.roll), Math.sin(p.roll), 0];
  const w: Vec3 = [Math.sin(p.roll), -Math.cos(p.roll), 0];
  const cz = -sOf([0, 0.056, 0]) + p.z0;
  const toGrip = (q: Vec3): Vec3 => {
    const d = v3.sub(q, c);
    const sa = v3.dot(d, a);
    const s1 = v3.dot(d, e1);
    const s2 = v3.dot(d, e2);
    return [u[0] * s1 + w[0] * s2, u[1] * s1 + w[1] * s2, -sa + cz];
  };
  const dirGrip = (q: Vec3): Vec3 => {
    const sa = v3.dot(q, a);
    const s1 = v3.dot(q, e1);
    const s2 = v3.dot(q, e2);
    return [u[0] * s1 + w[0] * s2, u[1] * s1 + w[1] * s2, -sa];
  };

  // antebraço: −Y da mão, com a extensão (em volta de X, para o dorso) e o desvio ulnar (em volta de Z)
  let fore: Vec3 = [0, -1, 0];
  fore = rot(fore, [1, 0, 0], p.extension);
  fore = rot(fore, [0, 0, 1], -p.deviation);
  const btn = toGrip(tipFinal);
  const surf = dirGrip(surfDir);
  return {
    fingers: fingers.map((f) => ({ bends: f.bends, phal: f.phal.map((q) => ({ a: toGrip(q.a), b: toGrip(q.b), dorsal: dirGrip(q.dorsal) })) })),
    thumb: { cmc: toGrip(CMC), mcp: toGrip(mcp), ip: toGrip(ip), tip: btn, nail: surf },
    button: { angle: Math.atan2(surf[1], surf[0]), z: btn[2] },
    wrist: toGrip([0, 0, 0]),
    forearm: v3.norm(dirGrip(fore)),
    hand: { o: toGrip([0, 0, 0]), x: dirGrip([1, 0, 0]), y: dirGrip([0, 1, 0]), z: dirGrip([0, 0, 1]) },
  };
}
