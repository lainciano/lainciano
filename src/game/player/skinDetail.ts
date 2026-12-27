import type { Digit } from "./handSculpt";
import { v3, type Vec3 } from "./sculpt";

/**
 * Coordenadas do detalhe fino da pele (M4), por vértice, no espaço de ligação da mão: o shader (`skinMaterial.ts`)
 * desenha com elas o que a malha (~1 mm) não segura e que tem de ficar nítido de perto: as rugas em arco no dorso das
 * juntas, os vincos finos de flexão na palma dos dedos, as linhas da palma e as veias do dorso. Como a coordenada da
 * unha, elas variam devagar pela superfície e a interpolação entre vértices é exata (o traço fica mais fino que o
 * triângulo). Calculadas na montagem (não vão para o arquivo assado).
 *
 * - `joint` (4 por vértice): s = distância ao longo do dedo até a junta mais próxima (m, + para a ponta), para cima
 *   (−1 palma .. 1 dorso, em raios), lado (−1..1) e o peso da junta (0 longe: no meio da falange vale 0, então o
 *   triângulo que cruza de uma junta para a outra não desenha vinco).
 * - `palm` (4 por vértice): x (para o polegar), y (para os dedos) e z (para o lado da palma) no referencial da mão, em
 *   metros desde o pulso, e o lado (dorso +1, palma −1) pela normal. O z separa a palma das polpas dos dedos dobrados.
 */

/** Força das rugas por junta (base/MCP, meio/PIP, ponta/DIP): a do meio é a que mais enruga. */
export const JOINT_AMP = [0.75, 1, 0.6] as const;
/** Alcance da junta ao longo do dedo (m): o peso cai de 1 a 0 entre `JOINT_NEAR` e `JOINT_FAR`. */
const JOINT_NEAR = 0.0045;
const JOINT_FAR = 0.0085;

export type HandFrame = { o: Vec3; x: Vec3; y: Vec3; z: Vec3; back: Vec3 };

const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

type Joint = { c: Vec3; axis: Vec3; up: Vec3; side: Vec3; r: number; amp: number };

function jointsOf(digits: readonly Digit[]): Joint[] {
  const out: Joint[] = [];
  for (const d of digits) {
    d.segs.forEach((s, i) => {
      const dir = v3.norm(v3.sub(s.b, s.a));
      const axis = i === 0 ? dir : v3.norm(v3.add(dir, v3.norm(v3.sub(d.segs[i - 1].b, d.segs[i - 1].a))));
      const up = v3.ortho(s.dorsal, axis);
      out.push({ c: s.a, axis, up, side: v3.cross(axis, up), r: s.ra, amp: JOINT_AMP[Math.min(i, JOINT_AMP.length - 1)] });
    });
  }
  return out;
}

export function skinDetail(positions: Float32Array, normals: Float32Array, digits: readonly Digit[], hand: HandFrame): { joint: Float32Array; palm: Float32Array } {
  const n = positions.length / 3;
  const joints = jointsOf(digits);
  const joint = new Float32Array(n * 4);
  const palm = new Float32Array(n * 4);
  const p: Vec3 = [0, 0, 0];
  for (let v = 0; v < n; v++) {
    p[0] = positions[v * 3];
    p[1] = positions[v * 3 + 1];
    p[2] = positions[v * 3 + 2];
    let best = -1;
    let bestW = 0;
    let bs = 0;
    let bu = 0;
    let bside = 0;
    for (const j of joints) {
      const d = v3.sub(p, j.c);
      const s = v3.dot(d, j.axis);
      const u = v3.dot(d, j.up);
      const w = v3.dot(d, j.side);
      const radial = Math.hypot(u, w);
      if (Math.abs(s) > JOINT_FAR || radial > j.r * 1.7) continue;
      const weight = j.amp * smooth(JOINT_FAR, JOINT_NEAR, Math.abs(s)) * smooth(j.r * 1.7, j.r * 1.25, radial);
      if (best >= 0 && Math.abs(s) >= Math.abs(bs)) continue;
      best = 1;
      bestW = weight;
      bs = s;
      bu = Math.max(-1, Math.min(1, u / j.r));
      bside = Math.max(-1, Math.min(1, w / j.r));
    }
    joint[v * 4] = best >= 0 ? bs : 0;
    joint[v * 4 + 1] = bu;
    joint[v * 4 + 2] = bside;
    joint[v * 4 + 3] = best >= 0 ? bestW : 0;
    const d = v3.sub(p, hand.o);
    palm[v * 4] = v3.dot(d, hand.x);
    palm[v * 4 + 1] = v3.dot(d, hand.y);
    palm[v * 4 + 2] = v3.dot(d, hand.z);
    const nb = normals[v * 3] * hand.back[0] + normals[v * 3 + 1] * hand.back[1] + normals[v * 3 + 2] * hand.back[2];
    palm[v * 4 + 3] = Math.max(-1, Math.min(1, nb * 1.6));
  }
  return { joint, palm };
}
