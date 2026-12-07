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
  /** A borda de subida começa um carinho (~3 s): encosta a cabeça na mão, orelhas para trás, rabo abana. */
  pet?: boolean;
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
const Z: V3 = [0, 0, 1];
const yawPitch = (yaw: number, pitch: number, roll = 0): Q => qMul(qAxis(Y, yaw), qMul(qAxis(X, -pitch), qAxis(Z, roll)));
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

/**
 * Quem vai na frente numa troca de pose (um cachorro não desce inteiro de uma vez): ao sentar e ao levantar do sentado
 * a garupa conduz; ao deitar e ao sentar do deitado é o peito (as patas da frente andam). O outro segue com atraso.
 */
const LEAD: Partial<Record<string, "hips" | "chest">> = {
  "em-pe>sentado": "hips",
  "sentado>em-pe": "hips",
  "sentado>deitado": "chest",
  "deitado>sentado": "chest",
};
/** Quando cada pata sai do lugar numa troca (fração da troca), na ordem em que um cachorro as move. */
const FOOT_START: Record<Leg, number> = { FL: 0.12, FR: 0.32, HL: 0.05, HR: 0.22 };
const FOOT_SPAN = 0.42;
const FOOT_LIFT = 0.035;

function stagedBlend(a: Pose, b: Pose, t: number, lead: "hips" | "chest" | undefined): Blend {
  const k = smooth(clamp(t, 0, 1));
  const out = poseBlend(a, b, k);
  if (lead) {
    const kl = smooth(clamp(t / 0.72, 0, 1));
    const kf = smooth(clamp((t - 0.28) / 0.72, 0, 1));
    // tronco rígido (a coluna de um cachorro quase não dobra ao sentar e levantar): em vez de mover garupa e peito
    // cada um por si (a distância encolhia e as costas arqueavam), gira o tronco em volta de um apoio com o
    // comprimento constante. Garupa conduz = as patas da frente ficam plantadas e o tronco gira em volta do peito
    // (as traseiras estendem ou dobram); peito conduz = a garupa fica e o peito desce ou sobe.
    const angle = (p: Pose) => Math.atan2(p.chest[1] - p.hips[1], p.chest[2] - p.hips[2]);
    const size = (p: Pose) => Math.hypot(p.chest[1] - p.hips[1], p.chest[2] - p.hips[2]);
    const th = angle(a) + (angle(b) - angle(a)) * kl;
    const L = size(a) + (size(b) - size(a)) * kl;
    const along: Vm = [0, Math.sin(th) * L, Math.cos(th) * L];
    if (lead === "hips") {
      out.chest = mixV(a.chest, b.chest, k);
      // ao levantar do sentado o peso vai para a frente (o peito avança e volta) antes das traseiras empurrarem
      if (a.hips[1] < b.hips[1]) out.chest[2] += Math.sin(Math.PI * k) * 0.035;
      out.hips = sub(out.chest, along);
      out.meta = a.meta + (b.meta - a.meta) * kl;
    } else {
      out.hips = mixV(a.hips, b.hips, kf);
      out.chest = add(out.hips, along);
    }
  }
  // as patas que mudam de lugar dão um passo (sobem em arco) em vez de deslizar, uma de cada vez
  for (const leg of LEG_IDS) {
    const from = a.feet[leg];
    const to = b.feet[leg];
    if (Math.hypot(to[0] - from[0], to[2] - from[2]) < 0.02) continue;
    const kk = smooth(clamp((t - FOOT_START[leg]) / FOOT_SPAN, 0, 1));
    const f = mixV(from, to, kk);
    f[1] += Math.sin(Math.PI * kk) * FOOT_LIFT;
    out.feet[leg] = f;
  }
  return out;
}

/** Sorteio determinístico (mulberry32): a vida do cachorro varia, mas a mesma semente repete. */
function rng32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Mola amortecida de um número (ω rad/s, ζ amortecimento). */
type Spring = { x: number; v: number };
const spring = (s: Spring, target: number, w: number, z: number, dt: number) => {
  s.v += (w * w * (target - s.x) - 2 * z * w * s.v) * dt;
  s.x += s.v * dt;
};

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
  // --- vida (F4): o que faz o cachorro parecer vivo e não um modelo cumprindo roteiro
  let rand = rng32(seed ^ 0x9e3779b9);
  type Life = {
    /** Olhadas rápidas para o lado (sacadas) e a volta. */
    glance: { y: Spring; p: Spring; ty: number; tp: number; next: number };
    /** Cabeça inclinada de curiosidade (quando olha alguém). */
    tilt: { s: Spring; target: number; next: number; hold: number };
    /** Orelhas: cada uma com o seu tremelique; as duas se erguem a cada olhada nova. */
    ear: [{ left: number; amp: number; next: number }, { left: number; amp: number; next: number }];
    perk: number;
    /** Troca o peso de uma perna para a outra quando parado. */
    shift: { s: Spring; target: number; next: number };
    /** Suspiro (sentado ou deitado, de tempos em tempos). */
    sigh: { left: number; next: number };
    /** Cansaço: sobe andando e trotando, desce parado; respira mais forte e ofega. */
    fatigue: number;
    breathPhase: number;
    /** Carinho. */
    pet: { left: number; held: boolean; k: Spring };
    /** Quanto o parado está "vivo" (0 andando ou trocando de pose … 1 parado). */
    idle: number;
    /** Molas da garupa e do peito sobre a pose (acomodam com um pouco de sobra no fim de cada troca). */
    hips: [Spring, Spring, Spring] | null;
    chest: [Spring, Spring, Spring] | null;
    blend: Blend | null;
  };
  const freshLife = (): Life => ({
    glance: { y: { x: 0, v: 0 }, p: { x: 0, v: 0 }, ty: 0, tp: 0, next: 0.8 + rand() * 2 },
    tilt: { s: { x: 0, v: 0 }, target: 0, next: 2 + rand() * 4, hold: 0 },
    ear: [
      { left: 0, amp: 0, next: 1.5 + rand() * 4 },
      { left: 0, amp: 0, next: 1.5 + rand() * 4 },
    ],
    perk: 0,
    shift: { s: { x: 0, v: 0 }, target: 0, next: 2 + rand() * 4 },
    sigh: { left: 0, next: 8 + rand() * 10 },
    fatigue: 0,
    breathPhase: phase0,
    pet: { left: 0, held: false, k: { x: 0, v: 0 } },
    idle: 1,
    hips: null,
    chest: null,
    blend: null,
  });
  let life = freshLife();

  const stepLife = (input: DogInput, dt: number, still: boolean) => {
    const L = life;
    const resting = !trans && (still || node === "sentado" || node === "deitado");
    L.idle = clamp(L.idle + (resting ? dt / 0.6 : -dt / 0.25), 0, 1);
    // carinho
    if (input.pet && !L.pet.held) L.pet.left = 3.2;
    L.pet.held = !!input.pet;
    L.pet.left = Math.max(0, L.pet.left - dt);
    spring(L.pet.k, L.pet.left > 0 ? 1 : 0, 5, 1, dt);
    const petting = L.pet.k.x > 0.3;
    // olhadas: de tempos em tempos olha para outro canto e volta (menos quando encara alguém ou ganha carinho)
    L.glance.next -= dt;
    if (L.glance.next <= 0) {
      const focused = !!input.lookAt;
      L.glance.next = (focused ? 1.6 : 1.1) + rand() * (focused ? 3.5 : 2.6);
      if (!petting && rand() < (focused ? 0.45 : 0.7)) {
        L.glance.ty = (rand() - 0.5) * (focused ? 0.45 : 0.9);
        L.glance.tp = (rand() - 0.5) * (focused ? 0.16 : 0.32);
        L.perk = 0.35;
      } else {
        L.glance.ty = 0;
        L.glance.tp = 0;
      }
    }
    spring(L.glance.y, L.glance.ty, 13, 0.9, dt);
    spring(L.glance.p, L.glance.tp, 13, 0.9, dt);
    L.perk = Math.max(0, L.perk - dt);
    // cabeça inclinada: curiosidade quando há alguém para olhar
    L.tilt.next -= dt;
    if (L.tilt.hold > 0) {
      L.tilt.hold -= dt;
      if (L.tilt.hold <= 0) L.tilt.target = 0;
    } else if (L.tilt.next <= 0) {
      L.tilt.next = 3 + rand() * 6;
      if (input.lookAt && rand() < 0.5) {
        L.tilt.target = (rand() < 0.5 ? -1 : 1) * (0.16 + rand() * 0.12);
        L.tilt.hold = 1 + rand() * 1.6;
        L.perk = 0.5;
      }
    }
    spring(L.tilt.s, L.tilt.target, 7, 0.75, dt);
    // orelhas: tremelique de uma de cada vez
    for (const e of L.ear) {
      e.next -= dt;
      e.left = Math.max(0, e.left - dt);
      if (e.next <= 0) {
        e.next = 2.5 + rand() * 6;
        e.left = 0.22;
        e.amp = 0.25 + rand() * 0.25;
      }
    }
    // peso: troca de perna parado em pé
    L.shift.next -= dt;
    if (L.shift.next <= 0) {
      L.shift.next = 3 + rand() * 6;
      L.shift.target = (rand() - 0.5) * 0.026;
    }
    spring(L.shift.s, node === "em-pe" && still ? L.shift.target : 0, 3.2, 1, dt);
    // suspiro
    L.sigh.next -= dt;
    L.sigh.left = Math.max(0, L.sigh.left - dt);
    if (L.sigh.next <= 0) {
      L.sigh.next = 9 + rand() * 12;
      if (!trans && (node === "sentado" || node === "deitado")) L.sigh.left = 2.2;
    }
    // cansaço e respiração (o ritmo integra a fase: mudar de ritmo não dá salto)
    const v = Math.abs(gait.speed);
    L.fatigue = clamp(L.fatigue + (v > 1.1 ? dt / 6 : v > 0.05 ? dt / 30 : -dt / 14), 0, 1);
    const effort = clamp(Math.max(input.breathing, L.fatigue) * (1 - 0.5 * L.pet.k.x), 0, 1);
    L.breathPhase += dt * (0.35 + 1.9 * effort);
    // garupa e peito: mola sobre a pose (troca com um assentar no fim, sem salto)
    const b = trans ? stagedBlend(POSES[trans.from], POSES[trans.to], trans.t, LEAD[`${trans.from}>${trans.to}`]) : poseBlend(POSES[node], POSES[node], 0);
    if (!L.hips || !L.chest) {
      L.hips = [{ x: b.hips[0], v: 0 }, { x: b.hips[1], v: 0 }, { x: b.hips[2], v: 0 }];
      L.chest = [{ x: b.chest[0], v: 0 }, { x: b.chest[1], v: 0 }, { x: b.chest[2], v: 0 }];
    }
    for (let i = 0; i < 3; i++) {
      spring(L.hips[i], b.hips[i], 16, 0.62, dt);
      spring(L.chest[i], b.chest[i], 16, 0.62, dt);
    }
    b.hips = [L.hips[0].x, L.hips[1].x, L.hips[2].x];
    b.chest = [L.chest[0].x, L.chest[1].x, L.chest[2].x];
    L.blend = b;
  };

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
    stepLife(input, dt, standing && Math.abs(speed) < 0.05 && !turning);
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
    const pant = Math.max(input.breathing, life.fatigue * (1 - life.pet.k.x * 0.6)) > 0.6 ? 1 : 0;
    tongue += (pant - tongue) * Math.min(1, dt * 6);
  };

  const build = (input: DogInput, turnRate: number): DogFrame => {
    const b = life.blend ?? (trans ? stagedBlend(POSES[trans.from], POSES[trans.to], trans.t, LEAD[`${trans.from}>${trans.to}`]) : poseBlend(POSES[node], POSES[node], 0));
    const gp = gaitPose(gait);
    const live = 1 - gait.settle;
    const barkK = barkLeft > 0 ? Math.sin(Math.PI * (1 - barkLeft / BARK_S)) : 0;
    const L = life;
    const petK = L.pet.k.x;
    const idleK = L.idle;
    const effort = clamp(Math.max(input.breathing, L.fatigue) * (1 - 0.5 * petK), 0, 1);
    // respiração: o peito sobe e alarga (mais fundo cansado); o suspiro é uma inspiração longa e uma soltada
    const sighK = L.sigh.left > 0 ? Math.sin(Math.PI * (1 - L.sigh.left / 2.2)) : 0;
    const breath = Math.sin(2 * Math.PI * L.breathPhase) * (0.0035 + 0.004 * effort) + sighK * 0.012;
    // andando: o tronco balança de lado com o passo (a garupa para um lado, o peito para o outro)
    const roll = gp.roll;
    const shiftX = L.shift.s.x;

    const hips: Vm = [b.hips[0] + roll * 0.55 + shiftX, b.hips[1] + gp.hipsY, b.hips[2]];
    let chest: Vm = [b.chest[0] - roll * 0.35 - shiftX * 0.35, b.chest[1] + gp.chestY + breath, b.chest[2] - barkK * 0.01 + petK * 0.012];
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
    // a cabeça: o olhar, mais as olhadas para o lado, o aceno do passo (a cabeça sobe e desce com as patas da frente),
    // o suspiro (baixa no fim) e o carinho (ergue o focinho para a mão e esfrega de um lado para o outro)
    const gl = (1 - petK) * (0.45 + 0.55 * idleK);
    const nod = Math.sin(4 * Math.PI * gait.phase + 0.6) * 0.035 * live;
    const yaw = look.yaw + b.headYaw + L.glance.y.x * gl - roll * 0.6;
    const pitch = look.pitch + b.headPitch + barkK * 0.105 + L.glance.p.x * gl + nod - sighK * 0.08 * (L.sigh.left < 1.1 ? 1 : 0) + petK * 0.24;
    const headRoll = L.tilt.s.x * (1 - petK) + petK * (0.12 + Math.sin(clock * 1.7) * 0.16);
    const share = LOOK_LIMIT.neckShare;
    const rNeck = qMul(rBody, yawPitch(yaw * share, pitch * share));
    const rHead = qMul(rNeck, yawPitch(yaw * (1 - share), pitch * (1 - share), headRoll));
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
    // orelhas: a atenção pedida, erguidas a cada olhada nova, para trás no carinho, cada uma com o seu tremelique
    const earBase = clamp(input.ears, -1, 1) * (1 - petK) - 0.9 * petK + (L.perk > 0 ? 0.35 : 0) * (1 - petK);
    const earQ = (i: 0 | 1, side: number) => {
      const e = L.ear[i];
      const tw = e.left > 0 ? Math.sin(Math.PI * (1 - e.left / 0.22) * 2) * e.amp : 0;
      return qMul(rHead, qMul(qAxis(X, -clamp(earBase, -1, 1) * 0.3 - tw * 0.6 + petK * 0.55), qAxis(Y, side * tw * 0.3)));
    };
    put("earL", add(head, qRot(rHead, off("earL", "head"))), earQ(0, 1));
    put("earR", add(head, qRot(rHead, off("earR", "head"))), earQ(1, -1));

    // --- rabo: sobe com a pose, balança em onda
    // abana mais no carinho; parado o rabo nunca congela (vai e volta devagar); andando acompanha o passo
    const wag = clamp(Math.max(input.wag, petK * 0.95), 0, 1);
    const wagHz = 3 + 3 * wag;
    const idleSway = (0.08 + 0.04 * Math.sin(clock * 0.37)) * Math.sin(2 * Math.PI * (clock * 0.45 + phase0)) * (1 - wag);
    const stepSway = Math.sin(2 * Math.PI * gait.phase) * 0.14 * live;
    let prev: Vm = add(hips, qRot(rHips, off("tail1", "hips")));
    const tailIds: BoneId[] = ["tail1", "tail2", "tail3", "tail4"];
    tailIds.forEach((id, k) => {
      const sway = wag * 0.5 * Math.sin(2 * Math.PI * (clock * wagHz + phase0) - k * 0.6) * (0.4 + 0.2 * k) + (idleSway + stepSway) * (0.5 + 0.25 * k);
      let q = qMul(rHips, qMul(qAxis(X, (b.tail * (k + 1)) / 2), qAxis(Y, sway)));
      // o rabo não atravessa o chão: o pedaço que desceria abaixo dele deita no chão (sentado, deitado)
      const nextId = tailIds[k + 1] ?? null;
      const seg = qRot(q, nextId ? off(nextId, id) : mul(off(id, tailIds[k - 1] ?? "hips"), 0.6));
      if (prev[1] + seg[1] < 0.02) {
        // para trás no chão (de onde ele vinha; reto para baixo vira para trás), descendo só até a altura do chão
        const h = Math.hypot(seg[0], seg[2]) > 0.2 * len(seg) ? norm([seg[0], 0, seg[2]]) : ([0, 0, -1] as Vm);
        const sy = clamp((0.02 - prev[1]) / len(seg), -0.95, 0.95);
        const c = Math.sqrt(1 - sy * sy);
        const want: Vm = [h[0] * c, sy, h[2] * c];
        q = qMul(qFromTo(norm(seg), want), q);
      }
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
      rand = rng32(seed ^ 0x9e3779b9);
      life = freshLife();
    },
  };
}
