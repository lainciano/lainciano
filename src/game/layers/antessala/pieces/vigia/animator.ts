import { GAIT_REST, gaitPose, stepGait, type GaitState } from "./gait";
import { hindTarget, metatarsusPitch, POLE, solveTwoBone } from "./ik";
import { POSE_GRAPH, posePath, POSES, type Pose, type PoseId } from "./poses";
import { BONE_INDEX, BONES, LEGS, type BoneId, type Leg, type V3 } from "./skeleton";

/**
 * Animador do Vigia (T1): a cada quadro mistura a pose (com as trocas do grafo), o andar ou o girar no lugar e as
 * camadas aditivas (olhar, rabo, orelhas, respiração, latido) e devolve a posição e a orientação de cada osso no
 * espaço do corpo. A coluna é uma cadeia de três segmentos entre garupa e peito; pescoço, cabeça e rabo são rígidos
 * a partir deles; as pernas vão por IK até as patas. Puro e determinístico; `dt` grande é fatiado.
 */

export type DogInput = {
  pose: PoseId;
  /** m/s, com sinal; só vale em pé. */
  speed: number;
  /** rad/s, girar; só vale em pé. */
  turn: number;
  /** Para onde olhar, no referencial do corpo. */
  lookAt: V3 | null;
  wag: number;
  /** −1 para trás … 1 em alerta. */
  ears: number;
  /** A borda de subida dispara um latido de 0,45 s. */
  bark: boolean;
  /** 0…1 (acima de 0,6 ofega: boca aberta, língua para fora). */
  breathing: number;
};

export type DogFrame = {
  /** 32 × 3: posição de cada osso no espaço do corpo. */
  world: Float32Array;
  /** 32 × 4: orientação de cada osso no espaço do corpo (quaternion x, y, z, w), relativa ao repouso. */
  rot: Float32Array;
  feet: Record<Leg, V3>;
  reached: Record<Leg, boolean>;
  planted: Record<Leg, boolean>;
  barking: boolean;
  /** 0…1. */
  tongue: number;
  /** Abertura da boca (rad). */
  jaw: number;
  look: { yaw: number; pitch: number };
  /** Giro acumulado do corpo (rad). */
  heading: number;
};

export type DogAnimator = { update(input: DogInput, dt: number, t: number): DogFrame; current(): PoseId; reset(pose?: PoseId): void };

export const LOOK_LIMIT = { yaw: 1.22, pitch: 0.61, neckShare: 0.4, near: 0.15 } as const;

/* ------------------------------------------------------------------ vetores e quaternions */

type Q = [number, number, number, number];
type Vm = [number, number, number];
const add = (a: V3, b: V3): Vm => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V3, b: V3): Vm => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V3, k: number): Vm => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): Vm => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const norm = (a: V3): Vm => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const mixV = (a: V3, b: V3, k: number): Vm => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const IDENT: Q = [0, 0, 0, 1];
const qMul = (a: Q, b: Q): Q => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
const qAxis = (axis: V3, angle: number): Q => {
  const s = Math.sin(angle / 2);
  return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(angle / 2)];
};
const qRot = (q: Q, v: V3): Vm => {
  const u: Vm = [q[0], q[1], q[2]];
  const t = mul(cross(u, v), 2);
  return add(add(v, mul(t, q[3])), cross(u, t));
};
/** Menor rotação que leva o unitário `a` ao unitário `b`. */
const qFromTo = (a: V3, b: V3): Q => {
  const d = dot(a, b);
  if (d > 0.999999) return [...IDENT];
  if (d < -0.999999) {
    const ax = norm(Math.abs(a[0]) < 0.9 ? cross(a, [1, 0, 0]) : cross(a, [0, 1, 0]));
    return [ax[0], ax[1], ax[2], 0];
  }
  const c = cross(a, b);
  const q: Q = [c[0], c[1], c[2], 1 + d];
  const l = Math.hypot(q[0], q[1], q[2], q[3]);
  return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
};
const X: V3 = [1, 0, 0];
const Y: V3 = [0, 1, 0];
/** Guinada para +x (esquerda) e arfagem para cima, com +z à frente. */
const yawPitch = (yaw: number, pitch: number): Q => qMul(qAxis(Y, yaw), qAxis(X, -pitch));
const rotY = (v: V3, a: number): Vm => [v[0] * Math.cos(a) + v[2] * Math.sin(a), v[1], -v[0] * Math.sin(a) + v[2] * Math.cos(a)];
const smooth = (t: number) => t * t * (3 - 2 * t);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/* ------------------------------------------------------------------ repouso */

const rest = (id: BoneId): V3 => BONES[BONE_INDEX[id]].head;
const off = (child: BoneId, parent: BoneId): Vm => sub(rest(child), rest(parent));
const dirOf = (child: BoneId, parent: BoneId): Vm => norm(off(child, parent));
const SPINE = [len(off("spine1", "hips")), len(off("spine2", "spine1")), len(off("chest", "spine2"))] as const;
const CARPUS: V3 = sub(rest("pawFL"), LEGS.FL.restFoot);
const PAW_H: V3 = sub(rest("pawHL"), LEGS.HL.restFoot);
const META = len(off("pawHL", "hockL"));
const LEG_IDS: Leg[] = ["FL", "FR", "HL", "HR"];
const TURN_GAIT = 0.35;
const BARK_S = 0.45;
const MAX_STEP = 1 / 30;
const MAX_STEPS = 10;

type Blend = { hips: Vm; chest: Vm; headPitch: number; headYaw: number; feet: Record<Leg, Vm>; tail: number; jaw: number; meta: number; poles: Record<Leg, Vm> };

function poseBlend(a: Pose, b: Pose, k: number): Blend {
  const feet = {} as Record<Leg, Vm>;
  const poles = {} as Record<Leg, Vm>;
  for (const leg of LEG_IDS) {
    feet[leg] = mixV(a.feet[leg], b.feet[leg], k);
    poles[leg] = norm(mixV(a.poles?.[leg] ?? POLE[leg], b.poles?.[leg] ?? POLE[leg], k));
  }
  const m = (x: number, y: number) => x + (y - x) * k;
  return { hips: mixV(a.hips, b.hips, k), chest: mixV(a.chest, b.chest, k), headPitch: m(a.head.pitch, b.head.pitch), headYaw: m(a.head.yaw, b.head.yaw), feet, tail: m(a.tail, b.tail), jaw: m(a.jaw, b.jaw), meta: m(a.meta, b.meta), poles };
}

export function createDogAnimator(seed = 0x5167): DogAnimator {
  // A semente só defasa as camadas contínuas (respiração, rabo): dois cachorros não respiram juntos.
  const phase0 = ((seed >>> 0) % 1000) / 1000;
  let node: PoseId = "em-pe";
  let trans: { from: PoseId; to: PoseId; t: number; dur: number } | null = null;
  let gait: GaitState = GAIT_REST;
  let turning = false;
  let heading = 0;
  let look = { yaw: 0, pitch: 0, vy: 0, vp: 0, ty: 0, tp: 0 };
  let barkLeft = 0;
  let barkHeld = false;
  let tongue = 0;
  let clock = 0;
  let last: DogFrame | null = null;

  const step = (input: DogInput, dt: number) => {
    clock += dt;
    // --- pose
    if (!trans) {
      if (input.pose !== node) {
        const next = posePath(node, input.pose)[1];
        if (next) trans = { from: node, to: next, t: 0, dur: POSE_GRAPH[node][next] ?? 1 };
      }
    } else if (posePath(trans.to, input.pose).length > posePath(trans.from, input.pose).length) {
      trans = { from: trans.to, to: trans.from, t: 1 - trans.t, dur: trans.dur };
    }
    if (trans) {
      trans.t += dt / trans.dur;
      if (trans.t >= 1) {
        node = trans.to;
        trans = null;
      }
    }
    // --- andar e girar (só em pé e parado de pose)
    const standing = node === "em-pe" && !trans;
    const speed = standing ? input.speed : 0;
    const turn = standing ? input.turn : 0;
    turning = Math.abs(speed) < 0.05 && Math.abs(turn) > 0.05;
    gait = stepGait(gait, turning ? TURN_GAIT : speed, dt);
    heading += turn * dt;
    // --- olhar (mola crítica)
    if (input.lookAt) {
      const d = sub(input.lookAt, rest("head"));
      if (len(d) >= LOOK_LIMIT.near) {
        look.ty = clamp(Math.atan2(d[0], d[2]), -LOOK_LIMIT.yaw, LOOK_LIMIT.yaw);
        look.tp = clamp(Math.atan2(d[1], Math.hypot(d[0], d[2])), -LOOK_LIMIT.pitch, LOOK_LIMIT.pitch);
      }
    } else {
      look.ty = 0;
      look.tp = 0;
    }
    const W = 8;
    look.vy += (W * W * (look.ty - look.yaw) - 2 * W * look.vy) * dt;
    look.vp += (W * W * (look.tp - look.pitch) - 2 * W * look.vp) * dt;
    look.yaw = clamp(look.yaw + look.vy * dt, -LOOK_LIMIT.yaw, LOOK_LIMIT.yaw);
    look.pitch = clamp(look.pitch + look.vp * dt, -LOOK_LIMIT.pitch, LOOK_LIMIT.pitch);
    // --- latido e língua
    if (input.bark && !barkHeld && barkLeft <= 0) barkLeft = BARK_S;
    barkHeld = input.bark;
    barkLeft = Math.max(0, barkLeft - dt);
    const pant = input.breathing > 0.6 ? 1 : 0;
    tongue += (pant - tongue) * Math.min(1, dt * 6);
  };

  const build = (input: DogInput, turnRate: number): DogFrame => {
    const b = trans ? poseBlend(POSES[trans.from], POSES[trans.to], smooth(clamp(trans.t, 0, 1))) : poseBlend(POSES[node], POSES[node], 0);
    const gp = gaitPose(gait);
    const live = 1 - gait.settle;
    const barkK = barkLeft > 0 ? Math.sin(Math.PI * (1 - barkLeft / BARK_S)) : 0;
    const breathHz = 0.4 + 1.8 * clamp(input.breathing, 0, 1);
    const breath = Math.sin(2 * Math.PI * (clock * breathHz + phase0)) * 0.003;

    const hips: Vm = [b.hips[0], b.hips[1] + gp.hipsY, b.hips[2]];
    let chest: Vm = [b.chest[0], b.chest[1] + gp.chestY + breath, b.chest[2] - barkK * 0.01];
    // --- coluna: três segmentos entre garupa e peito
    const total = SPINE[0] + SPINE[1] + SPINE[2] - 1e-4;
    let span = sub(chest, hips);
    if (len(span) > total) {
      chest = add(hips, mul(norm(span), total));
      span = sub(chest, hips);
    }
    const D = len(span);
    const dir = norm(span);
    let up = sub(Y, mul(dir, dot(Y, dir)));
    up = len(up) < 1e-6 ? [0, 0, 1] : norm(up);
    const cos = clamp((D - SPINE[1]) / (SPINE[0] + SPINE[2]), -1, 1);
    const sin = Math.sqrt(1 - cos * cos);
    const s1 = add(add(hips, mul(dir, SPINE[0] * cos)), mul(up, SPINE[0] * sin));
    const s2 = add(sub(chest, mul(dir, SPINE[2] * cos)), mul(up, SPINE[2] * sin));
    const rHips = qFromTo(dirOf("spine1", "hips"), norm(sub(s1, hips)));
    const rMid = qFromTo(dirOf("spine2", "spine1"), norm(sub(s2, s1)));
    const rBody = qFromTo(dirOf("chest", "spine2"), norm(sub(chest, s2)));

    const world = new Float32Array(BONES.length * 3);
    const rot = new Float32Array(BONES.length * 4);
    const put = (id: BoneId, p: V3, q: Q) => {
      const i = BONE_INDEX[id];
      world.set(p, i * 3);
      rot.set(q, i * 4);
    };
    put("root", [0, 0, 0], IDENT);
    put("hips", hips, rHips);
    put("spine1", s1, rMid);
    put("spine2", s2, rBody);
    put("chest", chest, rBody);

    // --- pescoço, cabeça, boca, orelhas
    const yaw = look.yaw + b.headYaw;
    const pitch = look.pitch + b.headPitch + barkK * 0.105;
    const share = LOOK_LIMIT.neckShare;
    const rNeck = qMul(rBody, yawPitch(yaw * share, pitch * share));
    const rHead = qMul(rNeck, yawPitch(yaw * (1 - share), pitch * (1 - share)));
    const neck1 = add(chest, qRot(rBody, off("neck1", "chest")));
    const neck2 = add(neck1, qRot(rNeck, off("neck2", "neck1")));
    const head = add(neck2, qRot(rNeck, off("head", "neck2")));
    const jawAngle = Math.max(b.jaw, barkK * 0.45, tongue * 0.2443);
    const rJaw = qMul(rHead, qAxis(X, jawAngle));
    const jaw = add(head, qRot(rHead, off("jaw", "head")));
    put("neck1", neck1, rNeck);
    put("neck2", neck2, rNeck);
    put("head", head, rHead);
    put("jaw", jaw, rJaw);
    put("tongue", add(jaw, qRot(rJaw, off("tongue", "jaw"))), rJaw);
    const rEar = qMul(rHead, qAxis(X, -clamp(input.ears, -1, 1) * 0.3));
    put("earL", add(head, qRot(rHead, off("earL", "head"))), rEar);
    put("earR", add(head, qRot(rHead, off("earR", "head"))), rEar);

    // --- rabo: sobe com a pose, balança em onda
    const wag = clamp(input.wag, 0, 1);
    const wagHz = 3 + 3 * wag;
    let prev: Vm = add(hips, qRot(rHips, off("tail1", "hips")));
    const tailIds: BoneId[] = ["tail1", "tail2", "tail3", "tail4"];
    tailIds.forEach((id, k) => {
      const sway = wag * 0.5 * Math.sin(2 * Math.PI * (clock * wagHz + phase0) - k * 0.6) * (0.4 + 0.2 * k);
      const q = qMul(rHips, qMul(qAxis(X, (b.tail * (k + 1)) / 2), qAxis(Y, sway)));
      put(id, prev, q);
      const next = tailIds[k + 1];
      if (next) prev = add(prev, qRot(q, off(next, id)));
    });

    // --- pernas
    const feet = {} as Record<Leg, V3>;
    const reached = {} as Record<Leg, boolean>;
    const planted = {} as Record<Leg, boolean>;
    for (const leg of LEG_IDS) {
      const L = LEGS[leg];
      const tag = leg[1] as "L" | "R";
      const front = leg[0] === "F";
      // alvo da pata: a da pose, mais o passo (andar) ou o arco em roda (girar)
      let foot: Vm = [...b.feet[leg]];
      const g = gp.feet[leg];
      const dz = g[2] - L.restFoot[2];
      if (turning) {
        const angle = ((dz * Math.abs(turnRate)) / TURN_GAIT) * Math.sign(turnRate);
        foot = rotY(foot, angle);
        foot[1] += g[1];
      } else foot = [foot[0], foot[1] + g[1], foot[2] + dz];
      planted[leg] = gp.planted[leg];
      if (front) {
        const scap = add(chest, qRot(rBody, off(`scapula${tag}`, "chest")));
        const shoulder = add(scap, qRot(rBody, off(`upperArm${tag}`, `scapula${tag}`)));
        const target = add(foot, CARPUS);
        const l1 = len(off(`foreArm${tag}`, `upperArm${tag}`));
        const l2 = len(off(`pawF${tag}`, `foreArm${tag}`));
        const ik = solveTwoBone(shoulder, target, l1, l2, b.poles[leg]);
        put(`scapula${tag}`, scap, rBody);
        put(`upperArm${tag}`, shoulder, qFromTo(dirOf(`foreArm${tag}`, `upperArm${tag}`), norm(sub(ik.mid, shoulder))));
        put(`foreArm${tag}`, ik.mid, qFromTo(dirOf(`pawF${tag}`, `foreArm${tag}`), norm(sub(ik.end, ik.mid))));
        put(`pawF${tag}`, ik.end, IDENT);
        feet[leg] = sub(ik.end, CARPUS);
        reached[leg] = ik.reached;
      } else {
        const hip = add(hips, qRot(rHips, off(`thigh${tag}`, "hips")));
        const paw = add(foot, PAW_H);
        const liftK = live > 0 ? clamp(g[1] / 0.045, 0, 1) : 0;
        const metaPitch = Math.max(b.meta, metatarsusPitch(planted[leg], liftK));
        const hockWant = hindTarget(paw, metaPitch, META);
        const l1 = len(off(`shin${tag}`, `thigh${tag}`));
        const l2 = len(off(`hock${tag}`, `shin${tag}`));
        const ik = solveTwoBone(hip, hockWant, l1, l2, b.poles[leg]);
        const pawAt = add(ik.end, sub(paw, hockWant));
        put(`thigh${tag}`, hip, qFromTo(dirOf(`shin${tag}`, `thigh${tag}`), norm(sub(ik.mid, hip))));
        put(`shin${tag}`, ik.mid, qFromTo(dirOf(`hock${tag}`, `shin${tag}`), norm(sub(ik.end, ik.mid))));
        put(`hock${tag}`, ik.end, qFromTo(dirOf(`pawH${tag}`, `hock${tag}`), norm(sub(pawAt, ik.end))));
        put(`pawH${tag}`, pawAt, IDENT);
        feet[leg] = sub(pawAt, PAW_H);
        reached[leg] = ik.reached;
      }
    }
    return { world, rot, feet, reached, planted, barking: barkLeft > 0, tongue, jaw: jawAngle, look: { yaw: look.yaw, pitch: look.pitch }, heading };
  };

  return {
    update(input, dt) {
      if (!(dt > 0) || !Number.isFinite(dt)) {
        if (!last) last = build(input, input.turn);
        return last;
      }
      const steps = Math.min(MAX_STEPS, Math.max(1, Math.ceil(dt / MAX_STEP)));
      const h = Math.min(dt, steps * MAX_STEP) / steps;
      for (let i = 0; i < steps; i++) step(input, h);
      last = build(input, input.turn);
      return last;
    },
    current: () => (trans ? (trans.t < 0.5 ? trans.from : trans.to) : node),
    reset(pose = "em-pe") {
      node = pose;
      trans = null;
      gait = GAIT_REST;
      heading = 0;
      look = { yaw: 0, pitch: 0, vy: 0, vp: 0, ty: 0, tp: 0 };
      barkLeft = 0;
      barkHeld = false;
      tongue = 0;
      clock = 0;
      last = null;
    },
  };
}
