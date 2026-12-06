import { LEGS, type Leg, type V3 } from "./skeleton";

/**
 * Poses assentadas do Vigia (T1) como dados, e o grafo das trocas permitidas. Cada pose diz onde ficam a garupa e o
 * peito, as quatro patas, a cabeça, o rabo e a boca; as pernas são resolvidas por IK no animador. `meta` é o ângulo do
 * metatarso traseiro com a vertical (em pé ~12°, sentado e deitado ele deita no chão). `poles` muda para onde os
 * cotovelos e joelhos apontam (deitado: cotovelo para baixo, joelho para fora).
 */

export type PoseId = "em-pe" | "sentado" | "deitado" | "bebendo" | "farejando";
export type Pose = {
  hips: V3;
  chest: V3;
  head: { yaw: number; pitch: number };
  feet: Record<Leg, V3>;
  /** Elevação do rabo (rad). */
  tail: number;
  /** Abertura da boca (rad). */
  jaw: number;
  meta: number;
  poles?: Partial<Record<Leg, V3>>;
};

const REST_FEET: Record<Leg, V3> = { FL: LEGS.FL.restFoot, FR: LEGS.FR.restFoot, HL: LEGS.HL.restFoot, HR: LEGS.HR.restFoot };
const deg = (d: number) => (d * Math.PI) / 180;
const pair = (x: number, z: number): [V3, V3] => [[x, 0, z], [-x, 0, z]];
const [sitHL, sitHR] = pair(0.1, -0.08);
const [lieFL, lieFR] = pair(0.08, 0.45);
const [lieHL, lieHR] = pair(0.12, -0.02);

export const POSES: Record<PoseId, Pose> = {
  "em-pe": { hips: [0, 0.5, -0.24], chest: [0, 0.52, 0.24], head: { yaw: 0, pitch: 0 }, feet: REST_FEET, tail: 0, jaw: 0, meta: deg(12) },
  sentado: {
    hips: [0, 0.22, -0.2],
    chest: [0, 0.5, 0.16],
    head: { yaw: 0, pitch: -0.55 },
    feet: { FL: REST_FEET.FL, FR: REST_FEET.FR, HL: sitHL, HR: sitHR },
    tail: 0.2,
    jaw: 0,
    meta: deg(80),
    poles: { HL: [1, 0.3, 0.6], HR: [-1, 0.3, 0.6] },
  },
  deitado: {
    hips: [0, 0.14, -0.22],
    chest: [0, 0.27, 0.22],
    head: { yaw: 0, pitch: -0.25 },
    feet: { FL: lieFL, FR: lieFR, HL: lieHL, HR: lieHR },
    tail: 0.1,
    jaw: 0,
    meta: deg(85),
    poles: { FL: [0, -1, -0.4], FR: [0, -1, -0.4], HL: [1, 0.2, 0.8], HR: [-1, 0.2, 0.8] },
  },
  bebendo: { hips: [0, 0.5, -0.24], chest: [0, 0.47, 0.235], head: { yaw: 0, pitch: -1.1 }, feet: REST_FEET, tail: 0.1, jaw: 0.1, meta: deg(12) },
  farejando: { hips: [0, 0.5, -0.24], chest: [0, 0.53, 0.235], head: { yaw: 0, pitch: 0.5 }, feet: REST_FEET, tail: 0.5, jaw: 0, meta: deg(12) },
};

/** Trocas permitidas e a duração de cada uma (s). */
export const POSE_GRAPH: Record<PoseId, Partial<Record<PoseId, number>>> = {
  "em-pe": { sentado: 0.9, bebendo: 0.7, farejando: 0.5 },
  sentado: { "em-pe": 0.9, deitado: 1.1 },
  deitado: { sentado: 1.1 },
  bebendo: { "em-pe": 0.7 },
  farejando: { "em-pe": 0.5 },
};

/** Menor caminho no grafo (busca em largura), incluindo as pontas. */
export function posePath(from: PoseId, to: PoseId): PoseId[] {
  if (from === to) return [from];
  const prev = new Map<PoseId, PoseId>();
  const queue: PoseId[] = [from];
  while (queue.length > 0) {
    const at = queue.shift() as PoseId;
    for (const next of Object.keys(POSE_GRAPH[at]) as PoseId[]) {
      if (next === from || prev.has(next)) continue;
      prev.set(next, at);
      if (next === to) {
        const path = [to];
        while (path[0] !== from) path.unshift(prev.get(path[0]) as PoseId);
        return path;
      }
      queue.push(next);
    }
  }
  return [from];
}
