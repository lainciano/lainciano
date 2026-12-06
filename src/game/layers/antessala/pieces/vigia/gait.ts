import { LEGS, type Leg, type V3 } from "./skeleton";

/**
 * Andar e trote procedurais do Vigia (T1). Cada pata tem uma fase: em apoio ela recua no referencial do corpo
 * exatamente na velocidade do corpo (não patina no chão); em balanço faz um arco e volta à frente. O passo e o
 * trote diferem no período, na fração de apoio e na ordem das patas (no trote as diagonais andam juntas). Parado,
 * as quatro assentam no repouso em 0,4 s. Puro e sem relógio próprio: quem chama dá `dt`.
 */

export const GAITS = {
  walk: { speed: [0.05, 1.1], period: 0.86, stance: 0.64, phase: { HL: 0, FL: 0.25, HR: 0.5, FR: 0.75 }, lift: 0.045 },
  trot: { speed: [1.1, 3.0], period: 0.52, stance: 0.5, phase: { HL: 0, FR: 0, HR: 0.5, FL: 0.5 }, lift: 0.07 },
} as const;

/** `blend`: 0 passo … 1 trote. `settle`: 0 andando … 1 assentado. */
export type GaitState = { phase: number; speed: number; settle: number; blend: number };
export const GAIT_REST: GaitState = { phase: 0, speed: 0, settle: 1, blend: 0 };

const MAX = GAITS.trot.speed[1];
const MIN = GAITS.walk.speed[0];
const SETTLE_S = 0.4;
const UNSETTLE_S = 0.2;
const BLEND_S = 0.25;
const LEG_IDS: Leg[] = ["FL", "FR", "HL", "HR"];
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const frac = (v: number) => v - Math.floor(v);

export function stepGait(s: GaitState, speed: number, dt: number): GaitState {
  if (!(dt > 0)) return s;
  const v = Math.max(-MAX, Math.min(MAX, Number.isFinite(speed) ? speed : 0));
  const moving = Math.abs(v) >= MIN;
  const settle = moving ? Math.max(0, s.settle - dt / UNSETTLE_S) : Math.min(1, s.settle + dt / SETTLE_S);
  const want = Math.abs(v) > GAITS.walk.speed[1] ? 1 : 0;
  const blend = want > s.blend ? Math.min(1, s.blend + dt / BLEND_S) : Math.max(0, s.blend - dt / BLEND_S);
  const period = mix(GAITS.walk.period, GAITS.trot.period, blend);
  const phase = moving ? frac(s.phase + (dt / period) * Math.sign(v)) : s.phase;
  return { phase, speed: moving ? v : 0, settle, blend };
}

/** Posição de cada pata no referencial do corpo (m), quais estão no chão e o balanço do tronco. */
export function gaitPose(s: GaitState): { feet: Record<Leg, V3>; hipsY: number; chestY: number; roll: number; planted: Record<Leg, boolean> } {
  const period = mix(GAITS.walk.period, GAITS.trot.period, s.blend);
  const stance = mix(GAITS.walk.stance, GAITS.trot.stance, s.blend);
  const lift = mix(GAITS.walk.lift, GAITS.trot.lift, s.blend);
  const offsets = s.blend > 0.5 ? GAITS.trot.phase : GAITS.walk.phase;
  const stride = Math.abs(s.speed) * period * stance;
  const live = 1 - s.settle;
  const feet = {} as Record<Leg, V3>;
  const planted = {} as Record<Leg, boolean>;
  for (const leg of LEG_IDS) {
    const rest = LEGS[leg].restFoot;
    const p = frac(s.phase + offsets[leg]);
    let z: number;
    let y = 0;
    if (p < stance) z = stride * (0.5 - p / stance);
    else {
      const u = (p - stance) / (1 - stance);
      z = stride * (u - 0.5);
      y = lift * Math.sin(Math.PI * u);
    }
    planted[leg] = s.settle >= 1 || p < stance;
    feet[leg] = [rest[0], rest[1] + y * live, rest[2] + z * live];
  }
  const w = Math.PI * 2 * s.phase;
  return { feet, planted, hipsY: Math.sin(w * 2) * 0.006 * live, chestY: Math.sin(w * 2 + 1.2) * 0.005 * live, roll: Math.sin(w) * 0.02 * live };
}
