import type * as THREE from "three";
import type { GameAudio } from "../audio/types";
import type { Action } from "../input/actions";
import type { InteractiveObject, LayerInstance } from "../layers/types";
import type { Engine } from "../runtime/engine";
import type { SaveV1, Settings } from "../save/schema";
import { moveWithCollision, segmentClear, type Box2, type Vec2 } from "../world/collision";
import { nearestPlace, pathBetween, type Place } from "../world/places";
import { coneHit, pickTarget, rayHit, touchHit, type AimDeps, type Target } from "../interaction/targeting";
import { createStepClock, GAIT_SPEED, strideLength, type Gait } from "../audio/footsteps";
import { surfaceAt } from "../world/surfaces";
import { motionReduced, systemReducedMotion } from "../runtime/motion";
import { clampSeatLook, outsideSeat } from "../runtime/seat";
import { createAim, stepAim } from "./aim";
import { createHands, type Hands, type HandsUpdate } from "./hands";
import type { PhoneKind } from "./phone";
import { flashDistance, flashNearFactor } from "./flashNear";

/**
 * Jogador em primeira pessoa (valores do brief da T8, verbatim):
 * andar 1,4 m/s · apertar o passo 2,2 m/s (controles R1) · agachar baixa o olho de 1,6 para 1,05 m · espiar (Z/X) inclina 12° e desloca
 * 0,28 m para o lado sem atravessar colisão · raio 0,22 · sensibilidade 0,0016 rad/px × settings.sensitivity no mouse
 * e × settings.touchSensitivity no toque (R6, R8); as teclas já mandam radianos.
 * - `goTo(lugar)` anda pelo grafo (`pathBetween`) com as mesmas velocidades; mexer-se (WASD) cancela e resolve
 *   `false`. Com movimento reduzido, escurece, teleporta e clareia.
 * - A câmera não gira sem pedido (R3): andar até um ponto ou lugar não mexe no olhar. Só se gira ao chegar a um lugar
 *   escolhido (para a frente dele), no ciclo (`lookAt`) e ao sentar; e, com o destino (tocado ou escolhido na lista e no
 *   mapa) a mais de 100° do olhar, antes de andar, parado. Olhar durante a rota vale e não cancela; quem olhou para outro lado não é virado depois.
 * - Todo giro automático dura `autoTurnSeconds`, em smoothstep (R4); com movimento reduzido é corte com escurecer.
 * - Andar livre parte em 0,15 s e para em 0,10 s (ease-out); rotas seguem em velocidade constante.
 * - O balanço lê a mesma fase da passada que o som (R2): uma descida por passo, no instante dele.
 * - Sentado, o olhar tem limite (R9); qualquer passo ou rota levanta.
 * - O balanço da câmera e das mãos some com `settings.bob` desligado ou com movimento reduzido.
 * - Colisão: círculo no plano XZ contra `layer.colliders` (paredes e móveis já vêm como caixas).
 */

export const PLAYER = {
  walk: GAIT_SPEED.walk,
  run: GAIT_SPEED.run,
  crouchSpeed: GAIT_SPEED.crouch,
  /** Partida e parada do andar livre, em segundos (R1). */
  accelSeconds: 0.15,
  stopSeconds: 0.1,
  /** Balanço (R2): descida andando e apertando o passo (m), lateral em fração dela, rolagem máxima. */
  bobWalk: 0.014,
  bobRun: 0.022,
  bobSide: 0.45,
  bobRollDeg: 0.2,
  breath: 0.003,
  breathHz: 0.22,
  eye: 1.6,
  /** Olho sentado no sofá (B16). */
  seatedEye: 1.12,
  crouchEye: 1.05,
  peekDeg: 12,
  peekShift: 0.28,
  /** A câmera ao espiar mantém esta folga das caixas (o plano próximo é 2 cm). */
  peekRadius: 0.12,
  radius: 0.22,
  /** rad por pixel de mouse com o ajuste em 1 (R6: 12,3 cm por volta a 800 DPI). */
  sensitivity: 0.0016,
  /** Destino tocado a mais que isto do olhar: vira antes de andar (R3). */
  tapTurnDeg: 100,
  /** Quanto se precisa olhar durante a rota (rad) para ela deixar o olhar com a pessoa; abaixo disso é tremor. */
  lookYield: 0.05,
  /** Corte com movimento reduzido: o escurecer que o cobre (R4). */
  cutSeconds: 0.12,
  pitchMin: -1.35,
  pitchMax: 1.2,
  /** Raio em que se considera "estar num lugar" (o do protótipo). */
  placeRadius: 0.3,
} as const;

const NO_BOUNDS: Box2 = { minX: -Infinity, maxX: Infinity, minZ: -Infinity, maxZ: Infinity };

export type CameraPose = { x: number; y: number; z: number; yaw: number; pitch: number };

export type PlayerOptions = {
  /** Estado do save (lugares trancados). */
  save?: () => SaveV1;
  audio?: GameAudio;
  /** Chegou a um lugar (ou saiu: `null`). */
  onPlace?: (place: string | null) => void;
  /** Toque num objeto ao alcance: agir (a interação completa é da T9). */
  onAct?: (object: InteractiveObject) => void;
  /** Foto de referência: sem balanço, respiração nem relógio próprio (o quadro sai igual a cada execução). */
  still?: boolean;
  /** Tique do botão da lanterna (som, quando houver). */
  onFlashClick?: () => void;
  /** Tecla do celular afundou (som). */
  onPhoneKey?: (key: string) => void;
  /** Só debug: o flip da T11 no lugar do slider. */
  phoneKind?: PhoneKind;
};

export type Player = {
  readonly place: string | null;
  readonly position: Vec2;
  goTo(place: string): Promise<boolean>;
  /** Anda até um ponto do chão (o toque): o olhar fica como está, salvo destino às costas (R3). `false` = não chegou. */
  walkTo(x: number, z: number, run?: boolean): Promise<boolean>;
  update(dt: number): void;
  apply(a: Action): void;
  dispose(): void;
  /** Põe o jogador num lugar na hora (início, foto de referência), já virado para onde o lugar olha. */
  placeAt(place: string): void;
  /** Toque na tela (NDC −1..1): objeto ao alcance age, objeto longe leva ao lugar dele, chão anda até o ponto. */
  tap(ndcX: number, ndcY: number, run: boolean, slop?: { x: number; y: number }): void;
  /** O objeto interativo sob um ponto da tela (NDC) e ao alcance, ou `null` (segurar por toque, T12). */
  pickAt(ndcX: number, ndcY: number, slop?: { x: number; y: number }): InteractiveObject | null;
  /** Debug: câmera presa numa pose (sem balanço nem espiar); `null` solta. */
  debugPose(pose: CameraPose | null): void;
  /** Painel de foco (B18): prende a câmera numa pose (sem balanço); `null` devolve a câmera ao jogador. */
  setFocusPose(pose: CameraPose | null): void;
  /** Debug/fotos: esconde as mãos. */
  setHandsVisible(v: boolean): void;
  /** Painel aberto (lista, leitor, exame, celular): a lanterna é guardada; ao voltar a andar, sacada. */
  setPanel(open: boolean): void;
  /** Desliga a corrida alternada (painel, pausa, aba escondida, foco perdido); em "segurar" não faz nada. */
  stopRun(): void;
  readonly hands: Hands;
  /** Mirando um objeto ao alcance (com histerese). */
  readonly aiming: boolean;
  /** Id do objeto mirado, ao alcance, habilitado e visível (com histerese de 3 leituras); null sem alvo. */
  readonly aimedId: string | null;
  /** Última leitura crua do centro da tela (sem histerese): o objeto acertado e se está ao alcance. */
  readonly aimTarget: Target | null;
  /**
   * Vira o olhar para um ponto do mundo (ciclo de alvos) na duração da R4, ou em `seconds`; com movimento reduzido é
   * corte com escurecer. `seconds` 0 = na hora, sem escurecer (fotos, debug).
   */
  lookAt(x: number, y: number, z: number, seconds?: number): void;
  /** O olhar chega de frente a (x, z)? Em pé, sempre; sentado, só dentro do limite de lado do assento (R9). */
  canFace(x: number, z: number): boolean;
  /** Movimento reduzido em vigor: o ajuste do jogo, ou o sistema (reativo). */
  readonly reduced: boolean;
  /** Ajustes mudaram (balanço, sensibilidade): as mãos e a câmera seguem na hora (o celular chama, T11). */
  updateSettings(s: Settings): void;
  /**
   * Senta (a câmera desce) ou levanta; qualquer passo ou rota levanta sozinho. Com `look`, ao sentar o olhar vira para o ponto
   * (controles R3: "chegar a um lugar escolhido") na duração da R4 (`autoTurnSeconds`), smoothstep; cede a qualquer olhar ou passo;
   * com movimento reduzido, corte. `front` é a direção da frente do assento (limite do olhar, R9); sem ela vale o rumo de `look`.
   */
  setSeated(on: boolean, look?: { x: number; y: number; z: number }, front?: Vec2): void;
  readonly seated: boolean;
};

/** Um giro automático em curso: de onde parte, quanto gira e em quanto tempo. */
type Turning = { y0: number; dy: number; p0: number; dp: number; t: number; dur: number };

/** Controles R4: giro automático leva `max(0,35 s; ângulo / 4 rad/s)`, com teto de 0,9 s. */
export function autoTurnSeconds(angle: number): number {
  return Math.min(0.9, Math.max(0.35, Math.abs(angle) / 4));
}

/** yaw da câmera (olhando −z em 0) para uma direção horizontal. */
const yawOf = (dx: number, dz: number) => Math.atan2(-dx, -dz);
/** Menor diferença angular a − b em (−π, π]. */
const angDiff = (a: number, b: number) => {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d <= -Math.PI) d += Math.PI * 2;
  return d;
};
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
/** O quanto a velocidade que dá a amplitude do balanço pode mudar por segundo (m/s²): parar de súbito não é salto. */
const GAIT_SLEW = 14;
/** Descida do balanço para a velocidade em que se anda de fato (m/s). */
const bobDepth = (speed: number) =>
  speed <= PLAYER.walk
    ? (PLAYER.bobWalk * speed) / PLAYER.walk
    : PLAYER.bobWalk + (PLAYER.bobRun - PLAYER.bobWalk) * Math.min(1, (speed - PLAYER.walk) / (PLAYER.run - PLAYER.walk));
/** Rampa ease-out (quadrática) de uma velocidade a outra: valor no instante `t` e distância percorrida até ele. */
type Ramp = { fx: number; fz: number; tx: number; tz: number; t: number; dur: number };
const STILL_RAMP: Ramp = { fx: 0, fz: 0, tx: 0, tz: 0, t: 0, dur: PLAYER.stopSeconds };
const rampAt = (from: number, to: number, t: number, dur: number) => to + (from - to) * (1 - Math.min(1, t / dur)) ** 2;
const rampDistance = (from: number, to: number, t: number, dur: number) => to * t + ((from - to) * dur * (1 - (1 - Math.min(1, t / dur)) ** 3)) / 3;
/** Giro maior que isto num quadro é salto (teleporte, rota reduzida): não é velocidade de câmera, a mão não reage. */
const LOOK_JUMP = 1.5;

type Route = {
  pts: Vec2[];
  i: number;
  face: { yaw: number; pitch: number } | null;
  run: boolean;
  /** `aim`: virando para o destino, parado; `turn`: virando para a frente do lugar, já nele. */
  phase: "aim" | "walk" | "turn" | "fadeOut" | "fadeIn";
  turning: Turning | null;
  /** Quanto a pessoa olhou durante a rota (rad). */
  looked: number;
  t: number;
  target: string | null;
  resolve(ok: boolean): void;
};

export function createPlayer(engine: Engine, layer: LayerInstance, settings: Settings, opts: PlayerOptions = {}): Player {
  const { three: T, camera, kit, scene } = engine;
  const graph = layer.places;
  const boxes = layer.colliders;
  // Movimento reduzido reativo: a preferência do sistema pode mudar com o jogo aberto, e os ajustes de movimento e de
  // balanço chegam por `updateSettings`. `reduced` vale para a câmera e as viagens; as mãos recebem `reduced || !bob`.
  let systemReduced = systemReducedMotion();
  let motion = settings.motion;
  let reduced = motionReduced(motion, systemReduced);
  let inertiaSetting = settings.inertia;
  let invertY = settings.invertY;
  let sprintToggle = settings.sprintMode === "toggle";
  let bobSetting = settings.bob;
  // A lanterna começa acesa, como no protótipo 7 aprovado (F apaga). Balanço desligado nos ajustes conta como
  // movimento reduzido para as mãos (sem ociosa nem balanço).
  const hands = createHands(T, kit, camera, scene, {
    seed: 7,
    reduced: reduced || !bobSetting,
    still: opts.still === true,
    flashOn: true,
    onClick: opts.onFlashClick,
    onKey: opts.onPhoneKey,
    phoneKind: opts.phoneKind,
  });
  const still = opts.still === true;
  let sway = bobSetting && !reduced && !still;
  const refreshMotion = () => {
    sway = bobSetting && !reduced && !still;
    hands.setReduced(reduced || !bobSetting);
  };
  const media = typeof window !== "undefined" ? window.matchMedia?.("(prefers-reduced-motion: reduce)") : undefined;
  const onMedia = (e: MediaQueryListEvent) => {
    systemReduced = e.matches;
    reduced = motionReduced(motion, systemReduced);
    refreshMotion();
  };
  media?.addEventListener?.("change", onMedia);
  let sens = PLAYER.sensitivity * settings.sensitivity;
  let touchSens = PLAYER.sensitivity * settings.touchSensitivity;

  let pos: Vec2 = { x: 0, z: 0 };
  let yaw = 0;
  let pitch = 0;
  /** Olhar do fim do quadro anterior (para a velocidade angular que alimenta a inércia da mão); `false` = sem referência. */
  const lookPrev = { yaw: 0, pitch: 0 };
  let lookKnown = false;
  let eye: number = PLAYER.eye;
  let place: string | null = null;
  let move = { x: 0, z: 0 };
  /** Shift segurado (ou ligado, em "alternar"); correr de fato é `runHeld && !crouch` (soltar o C com Shift ainda apertado volta a correr). */
  let runHeld = false;
  /** Em "alternar": o último aperto do Shift trocou a corrida (e ainda pode ser desfeito, se virar olhar). */
  let runFlipped = false;
  const stopRun = () => {
    if (!sprintToggle) return;
    runHeld = false;
    runFlipped = false;
  };
  let crouch = false;
  /** Sentado no sofá (B16): olho baixo até andar. `seatFront` é o yaw da frente do assento (limite do olhar, R9). */
  let seated = false;
  let seatFront = 0;
  const targetEye = () => (crouch ? PLAYER.crouchEye : seated ? PLAYER.seatedEye : PLAYER.eye);
  const isRunning = () => runHeld && !crouch;
  let peekTarget = 0;
  let peek = 0;
  /** A fase da passada: o som e o balanço leem a mesma (R2). */
  const stride = createStepClock();
  /** Velocidade de fato (suavizada), que dá a amplitude do balanço. */
  let gaitSpeed = 0;
  /** Velocidade do andar livre nos eixos de tela (x direita, z para trás). */
  let ramp: Ramp = STILL_RAMP;
  let moving = false;
  let time = 0;
  let route: Route | null = null;
  let pose: CameraPose | null = null;
  let focusPose: CameraPose | null = null;
  let disposed = false;

  const isOpen = (id: string) => {
    const p = graph.places[id];
    if (!p) return false;
    const save = opts.save?.();
    return !(p.locked && save && p.locked(save));
  };

  const setPlace = (id: string | null) => {
    if (id === place) return;
    place = id;
    opts.onPlace?.(id);
  };

  const free = (p: Vec2) => segmentClear(p, p, PLAYER.radius, boxes, NO_BOUNDS);

  const cancelRoute = () => {
    if (!route) return;
    const r = route;
    route = null;
    if (r.phase === "fadeOut" || r.phase === "fadeIn") engine.setFade(1);
    r.resolve(false);
  };

  /** Pontos até (x, z): direto se o caminho está livre; senão pelo grafo, do lugar alcançável mais perto. */
  const routeTo = (to: Vec2, targetPlace: string | null): Vec2[] | null => {
    if (segmentClear(pos, to, PLAYER.radius * 0.86, boxes, NO_BOUNDS)) return [to];
    const nearestReachable = (p: Vec2) => {
      let best: string | null = null;
      let bestD = Infinity;
      for (const n of Object.values(graph.places)) {
        if (!isOpen(n.id)) continue;
        const d = Math.hypot(n.x - p.x, n.z - p.z);
        if (d < bestD && (d < 0.05 || segmentClear(p, n, PLAYER.radius * 0.86, boxes, NO_BOUNDS))) {
          best = n.id;
          bestD = d;
        }
      }
      return best;
    };
    const start = nearestReachable(pos);
    const end = targetPlace ?? nearestReachable(to);
    if (!start || !end) return null;
    const path = pathBetween(graph, start, end, isOpen);
    if (!path) return null;
    const pts: Vec2[] = [graph.places[start], ...path.map((id) => graph.places[id])].map((p) => ({ x: p.x, z: p.z }));
    if (!targetPlace) pts.push(to);
    return pts;
  };

  const faceOf = (p: Place) => ({ yaw: yawOf(p.face.x, p.face.z), pitch: p.pitch });

  const startTurn = (dy: number, dp: number, dur = autoTurnSeconds(Math.hypot(dy, dp))): Turning => ({ y0: yaw, dy, p0: pitch, dp, t: 0, dur });
  /** Avança um giro (smoothstep); devolve true quando acabou. */
  const stepTurn = (g: Turning, dt: number): boolean => {
    g.t += dt;
    const k = clamp(g.t / g.dur, 0, 1);
    const e = k * k * (3 - 2 * k);
    yaw = g.y0 + g.dy * e;
    pitch = g.p0 + g.dp * e;
    return k >= 1;
  };

  /** Segundos desde o corte do movimento reduzido, enquanto o escurecer ainda clareia. */
  let cutFor: number | null = null;
  const endCut = () => {
    if (cutFor === null) return;
    cutFor = null;
    engine.setFade(1);
  };
  /** Gira na hora (movimento reduzido), escondido por um escurecer curto (R4). */
  const cutTo = (dy: number, dp: number) => {
    turn = null;
    yaw += dy;
    pitch += dp;
    lookKnown = false;
    if (Math.hypot(dy, dp) > 0.01) {
      cutFor = 0;
      engine.setFade(0);
    }
    applyCamera();
  };

  const startRoute = (pts: Vec2[], face: Route["face"], target: string | null, run: boolean, aimFirst: boolean): Promise<boolean> => {
    cancelRoute();
    endCut();
    turn = null;
    ramp = STILL_RAMP;
    seated = false;
    // destino às costas (tocado, ou lugar escolhido): vira para ele antes, parado (R3)
    const to = pts[pts.length - 1];
    const behind = Math.hypot(to.x - pos.x, to.z - pos.z) > 0.05 ? angDiff(yawOf(to.x - pos.x, to.z - pos.z), yaw) : 0;
    const turnFirst = aimFirst && !reduced && Math.abs(behind) > (PLAYER.tapTurnDeg * Math.PI) / 180;
    const turning = turnFirst ? startTurn(behind, 0) : null;
    return new Promise<boolean>((resolve) => {
      route = { pts, i: 0, face, run, phase: reduced ? "fadeOut" : turnFirst ? "aim" : "walk", turning, looked: 0, t: 0, target, resolve };
    });
  };

  const arrive = (target: string | null) => {
    setPlace(target ?? nearestPlace(graph, pos, isOpen, PLAYER.placeRadius));
  };

  const finishRoute = (r: Route) => {
    route = null;
    arrive(r.target);
    r.resolve(true);
  };

  /** Avança a rota; devolve true se o jogador se moveu neste quadro. */
  const stepRoute = (dt: number): boolean => {
    const r = route;
    if (!r) return false;
    if (r.phase === "fadeOut" || r.phase === "fadeIn") {
      r.t += dt;
      const k = clamp(r.t / (r.phase === "fadeOut" ? 0.12 : 0.15), 0, 1);
      engine.setFade(r.phase === "fadeOut" ? 1 - k : k);
      if (k < 1) return false;
      if (r.phase === "fadeOut") {
        const last = r.pts[r.pts.length - 1];
        pos = { ...last };
        if (r.face) ({ yaw, pitch } = r.face);
        lookKnown = false;
        r.phase = "fadeIn";
        r.t = 0;
        return false;
      }
      finishRoute(r);
      return false;
    }
    if (r.phase === "aim" || r.phase === "turn") {
      // sem giro (a pessoa olhou para outro lado): segue
      if (r.turning && !stepTurn(r.turning, dt)) return false;
      r.turning = null;
      if (r.phase === "aim") r.phase = "walk";
      else finishRoute(r);
      return false;
    }
    const target = r.pts[r.i];
    const dx = target.x - pos.x;
    const dz = target.z - pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.02) {
      r.i += 1;
      if (r.i >= r.pts.length) {
        const dy = r.face ? angDiff(r.face.yaw, yaw) : 0;
        const dp = r.face ? r.face.pitch - pitch : 0;
        if (Math.hypot(dy, dp) < 0.01) {
          yaw += dy;
          pitch += dp;
          finishRoute(r);
        } else {
          r.turning = startTurn(dy, dp);
          r.phase = "turn";
        }
      }
      return false;
    }
    const speed = r.run ? PLAYER.run : PLAYER.walk;
    const stepLen = Math.min(dist, speed * dt);
    const next = moveWithCollision(pos, { x: (dx / dist) * stepLen, z: (dz / dist) * stepLen }, PLAYER.radius, boxes, NO_BOUNDS);
    const moved = Math.hypot(next.x - pos.x, next.z - pos.z);
    pos = next;
    if (stepLen > 1e-4 && moved < stepLen * 0.05) {
      // preso (algo no caminho que o grafo não previu): desiste sem atravessar
      route = null;
      arrive(null);
      r.resolve(false);
      return false;
    }
    return moved > 1e-4;
  };

  const stepFree = (dt: number): boolean => {
    const len = Math.hypot(move.x, move.z);
    const speed = crouch ? PLAYER.crouchSpeed : isRunning() ? PLAYER.run : PLAYER.walk;
    const k = len < 1e-6 ? 0 : speed / Math.max(1, len);
    const tx = move.x * k;
    const tz = move.z * k;
    if (tx !== ramp.tx || tz !== ramp.tz) {
      // alvo novo (tecla, andadura): a rampa recomeça da velocidade de agora
      ramp = { fx: rampAt(ramp.fx, ramp.tx, ramp.t, ramp.dur), fz: rampAt(ramp.fz, ramp.tz, ramp.t, ramp.dur), tx, tz, t: 0, dur: k === 0 ? PLAYER.stopSeconds : PLAYER.accelSeconds };
    }
    const t = ramp.t + dt;
    const mx = rampDistance(ramp.fx, ramp.tx, t, ramp.dur) - rampDistance(ramp.fx, ramp.tx, ramp.t, ramp.dur);
    const mz = rampDistance(ramp.fz, ramp.tz, t, ramp.dur) - rampDistance(ramp.fz, ramp.tz, ramp.t, ramp.dur);
    ramp.t = t;
    if (Math.hypot(mx, mz) < 1e-9) return false;
    const sy = Math.sin(yaw);
    const cy = Math.cos(yaw);
    // direita = (cos, −sin); frente = (−sin, −cos); move.z −1 é para a frente
    const dx = cy * mx + sy * mz;
    const dz = -sy * mx + cy * mz;
    const next = moveWithCollision(pos, { x: dx, z: dz }, PLAYER.radius, boxes, NO_BOUNDS);
    const moved = Math.hypot(next.x - pos.x, next.z - pos.z) > 1e-5;
    pos = next;
    if (moved) setPlace(nearestPlace(graph, pos, isOpen, PLAYER.placeRadius));
    return moved;
  };

  const walkToPoint = (x: number, z: number, run: boolean): Promise<boolean> => {
    let target = { x, z };
    for (let k = 0; k < 30 && !free(target); k++) target = { x: target.x + (pos.x - target.x) * 0.12, z: target.z + (pos.z - target.z) * 0.12 };
    const pts = free(target) ? routeTo(target, null) : null;
    return pts ? startRoute(pts, null, null, run, true) : Promise.resolve(false);
  };

  /** Rota até um lugar; ao chegar, vira para a frente dele. */
  const goPlace = (id: string, aimFirst: boolean): Promise<boolean> => {
    const p = graph.places[id];
    if (!p || !isOpen(id) || disposed) return Promise.resolve(false);
    const pts = routeTo({ x: p.x, z: p.z }, id);
    if (!pts) return Promise.resolve(false);
    setPlace(null);
    return startRoute(pts, faceOf(p), id, false, aimFirst);
  };

  const raycaster = new T.Raycaster();
  const floorPlane = new T.Plane(new T.Vector3(0, 1, 0), 0);
  const hit = new T.Vector3();
  const ndc = new T.Vector2();

  let panel = false;
  let aiming = false;
  let aimedId: string | null = null;
  let aimTarget: Target | null = null;
  let aim = createAim();
  /** Entrada das mãos, reaproveitada a cada quadro. */
  const handsIn: HandsUpdate = { moving: false, run: false, bob: 0, crouch: false, panel: false, aiming: false };
  const saveState = () => opts.save?.();
  let aimClock = 0;
  /** O que a mira com folga (R11, R12) precisa: nunca acerta através do que há na cena (o corpo anda com o jogador). */
  const aimDeps = (): AimDeps => ({ three: T, raycaster, camera, objects: layer.objects, state: saveState(), player: pos, occluders: { scene, ignore: [hands.body] } });
  /** O que está sob um ponto da tela (NDC): o raio dele ou, no toque, o do dedo com os 22 px em volta. */
  const seenAt = (at: THREE.Vector2, slop?: { x: number; y: number }) => (slop ? touchHit(aimDeps(), at, slop) : rayHit(raycaster, camera, at, layer.objects, saveState()));
  /** Leitura do centro da tela: o objeto interativo acertado (habilitado, visível, não encoberto) e o alcance. */
  const readAim = (): Target | null => pickTarget(coneHit(aimDeps()), pos);

  /** Virada suave do olhar (ciclo de alvos, sentar). */
  let turn: Turning | null = null;
  /** Giro em curso que ainda traz o olhar sentado para dentro do limite: nada o interrompe, senão o olhar ficaria preso fora (R9). */
  const settlingIntoSeat = () => seated && turn !== null && outsideSeat({ yaw, pitch }, seatFront);

  /** Ângulo do balanço a partir da fase da passada (câmera e mãos). */
  const bobAngle = () => Math.PI * (stride.phase + 0.5);

  /** A pessoa olha (mouse, dedo ou tecla), em radianos. */
  const lookBy = (dYaw: number, dPitch: number) => {
    if (settlingIntoSeat()) return;
    turn = null;
    if (seated) {
      ({ yaw, pitch } = clampSeatLook({ yaw, pitch }, { yaw: dYaw, pitch: dPitch }, seatFront));
      return;
    }
    const before = pitch;
    yaw += dYaw;
    pitch = clamp(pitch + dPitch, PLAYER.pitchMin, PLAYER.pitchMax);
    const r = route;
    if (!r) return;
    // durante a rota o olhar não a cancela; um giro dela em curso acompanha o tremor e cede a um olhar de verdade
    r.looked += Math.hypot(dYaw, pitch - before);
    if (r.turning) {
      r.turning.y0 += dYaw;
      r.turning.p0 += pitch - before;
    }
    if (r.looked > PLAYER.lookYield) {
      r.face = null;
      r.turning = null;
    }
  };

  const applyCamera = () => {
    const fixed = focusPose ?? pose;
    if (fixed) {
      camera.position.set(fixed.x, fixed.y, fixed.z);
      camera.rotation.set(fixed.pitch, fixed.yaw, 0, "YXZ");
      camera.updateMatrixWorld();
      return;
    }
    const amp = sway ? bobDepth(gaitSpeed) : 0;
    const walking = Math.min(1, gaitSpeed / PLAYER.walk);
    const swing = bobAngle();
    // no instante do passo o seno é ±1 (fundo da descida); o lado troca a cada passo
    const bobY = -(Math.sin(swing) ** 2) * amp;
    const bobX = Math.cos(swing) * amp * PLAYER.bobSide;
    // respiração é de quem está parado: some enquanto se anda
    const breath = sway ? Math.sin(time * Math.PI * 2 * PLAYER.breathHz) * PLAYER.breath * (1 - walking) : 0;
    // espiar: desloca para o lado (direita da câmera) até onde a colisão deixa, e inclina
    const right = { x: Math.cos(yaw), z: -Math.sin(yaw) };
    const want = { x: right.x * peek * PLAYER.peekShift, z: right.z * peek * PLAYER.peekShift };
    const allowed = moveWithCollision(pos, want, PLAYER.peekRadius, boxes, NO_BOUNDS);
    const ox = allowed.x - pos.x;
    const oz = allowed.z - pos.z;
    camera.position.set(pos.x + Math.cos(yaw) * bobX + ox, eye + bobY + breath, pos.z - Math.sin(yaw) * bobX + oz);
    const roll = (-peek * PLAYER.peekDeg * Math.PI) / 180 + (sway ? (Math.cos(swing) * walking * PLAYER.bobRollDeg * Math.PI) / 180 : 0);
    camera.rotation.set(pitch, yaw, roll, "YXZ");
    camera.updateMatrixWorld();
  };

  const player: Player = {
    get place() {
      return place;
    },
    get position() {
      return { ...pos };
    },
    hands,
    get aiming() {
      return aiming;
    },
    get aimedId() {
      return aimedId;
    },
    get aimTarget() {
      return aimTarget;
    },
    get reduced() {
      return reduced;
    },
    lookAt(x, y, z, seconds) {
      if (disposed || route) return;
      const dx = x - pos.x;
      const dz = z - pos.z;
      const targetYaw = yawOf(dx, dz);
      const targetPitch = clamp(Math.atan2(y - eye, Math.hypot(dx, dz)), PLAYER.pitchMin, PLAYER.pitchMax);
      let dy = angDiff(targetYaw, yaw);
      let dp = targetPitch - pitch;
      if (seated) {
        // sentado, o giro vai pela frente do assento (nunca por trás do encosto) e para no limite
        const to = clampSeatLook({ yaw: seatFront, pitch: 0 }, { yaw: angDiff(targetYaw, seatFront), pitch: targetPitch }, seatFront);
        dy = to.yaw - seatFront - angDiff(yaw, seatFront);
        dp = to.pitch - pitch;
      }
      if (seconds !== undefined && seconds <= 0) {
        turn = null;
        yaw += dy;
        pitch += dp;
        lookKnown = false;
        applyCamera();
        return;
      }
      if (reduced) cutTo(dy, dp);
      else turn = startTurn(dy, dp, seconds);
    },
    updateSettings(next) {
      bobSetting = next.bob;
      motion = next.motion;
      reduced = motionReduced(motion, systemReduced);
      inertiaSetting = next.inertia;
      invertY = next.invertY;
      // trocar o modo solta o passo apertado: um "alternar" ligado não fica preso
      if ((next.sprintMode === "toggle") !== sprintToggle) {
        sprintToggle = !sprintToggle;
        runHeld = false;
        runFlipped = false;
      }
      sens = PLAYER.sensitivity * next.sensitivity;
      touchSens = PLAYER.sensitivity * next.touchSensitivity;
      refreshMotion();
    },
    goTo: (id) => goPlace(id, true),
    walkTo: (x, z, run = false) => (disposed ? Promise.resolve(false) : walkToPoint(x, z, run)),
    placeAt(id) {
      const p = graph.places[id];
      if (!p) return;
      cancelRoute();
      endCut();
      turn = null;
      pos = { x: p.x, z: p.z };
      ({ yaw, pitch } = faceOf(p));
      lookKnown = false;
      seated = false;
      ramp = STILL_RAMP;
      gaitSpeed = 0;
      stride.rest();
      eye = targetEye();
      setPlace(id);
      applyCamera();
    },
    update(dt) {
      if (disposed) return;
      if (!still) time += dt;
      if (cutFor !== null) {
        cutFor += dt;
        engine.setFade(Math.min(1, cutFor / PLAYER.cutSeconds));
        if (cutFor >= PLAYER.cutSeconds) cutFor = null;
      }
      const was = { x: pos.x, z: pos.z };
      // a andadura é a de antes do quadro (a rota pode terminar dentro dele)
      const gait: Gait = route ? (route.run ? "run" : "walk") : crouch ? "crouch" : isRunning() ? "run" : "walk";
      const fromRoute = route ? stepRoute(dt) : false;
      const fromFree = route ? false : stepFree(dt);
      moving = fromRoute || fromFree;
      if (turn && !route && stepTurn(turn, dt)) turn = null;
      if (moving && seated) seated = false;
      eye += (targetEye() - eye) * Math.min(1, dt * 5);
      peek += (peekTarget - peek) * Math.min(1, dt * 8);
      // Passos pela distância andada: um a cada passada da andadura; o balanço lê a mesma fase.
      const metres = moving ? Math.hypot(pos.x - was.x, pos.z - was.z) : 0;
      const actual = dt > 0 ? metres / dt : 0;
      gaitSpeed += clamp(actual - gaitSpeed, -GAIT_SLEW * dt, GAIT_SLEW * dt);
      if (moving) {
        if (stride.advance(metres, strideLength(gait))) opts.audio?.step(surfaceAt(pos, layer.surfaces, "granilite"), gait === "crouch" ? 0.55 : gait === "run" ? 1.2 : 1);
      } else if (gaitSpeed === 0) stride.rest(); // parar e voltar a andar: o 1º passo vem depois de meia passada
      applyCamera();
      // o corpo de sombra fica nos pés, virado para onde se olha
      hands.body.position.set(pos.x, 0, pos.z);
      hands.body.rotation.y = yaw;
      // mirar: a cada 50 ms o centro da tela; a histerese (3 leituras iguais) segura o alvo, então a mão e o aviso
      // não oscilam na borda de um objeto e o alvo troca em ~150 ms
      aimClock -= dt;
      if (aimClock <= 0) {
        aimClock = 0.05;
        aimTarget = panel ? null : readAim();
        aim = stepAim(aim, aimTarget && aimTarget.inReach ? aimTarget.id : null);
        aimedId = panel ? null : aim.current;
        aiming = aimedId !== null;
      }
      handsIn.moving = moving;
      handsIn.run = isRunning() || !!route?.run;
      handsIn.bob = bobAngle();
      handsIn.crouch = crouch;
      handsIn.panel = panel;
      handsIn.aiming = aiming;
      // velocidade angular da câmera neste quadro (mouse, teclas, toque, rota, viradas): limitada na mola (picos do
      // mouse travado e do arraste); sem referência (1º quadro, teleporte) ou com a câmera fixada pelo debug, zero
      handsIn.yawRate = 0;
      handsIn.pitchRate = 0;
      if (inertiaSetting && lookKnown && !pose && dt > 0) {
        const dy = angDiff(yaw, lookPrev.yaw);
        const dp = pitch - lookPrev.pitch;
        if (Math.abs(dy) < LOOK_JUMP && Math.abs(dp) < LOOK_JUMP) {
          handsIn.yawRate = dy / dt;
          handsIn.pitchRate = dp / dt;
        }
      }
      lookPrev.yaw = yaw;
      lookPrev.pitch = pitch;
      lookKnown = true;
      // a lanterna de perto não estoura: o que está à frente (parede, móvel, chão) pelas caixas da camada
      handsIn.near = flashNearFactor(flashDistance(pos.x, pos.z, camera.position.y, yaw, pitch, boxes));
      hands.update(dt, handsIn);
    },
    setSeated(on, look, front) {
      seated = on;
      if (!on) return;
      // senta parado: o resto da rampa de quem acabou de soltar a tecla não levanta ninguém
      ramp = STILL_RAMP;
      seatFront = front ? yawOf(front.x, front.z) : look ? yawOf(look.x - pos.x, look.z - pos.z) : yaw;
      if (!look || disposed || route) return;
      // o olhar mira o ponto a partir do olho SENTADO (o de destino), não do que ainda está descendo
      const dx = look.x - pos.x;
      const dz = look.z - pos.z;
      const dy = angDiff(yawOf(dx, dz), yaw);
      const tp = clamp(Math.atan2(look.y - targetEye(), Math.hypot(dx, dz)), PLAYER.pitchMin, PLAYER.pitchMax);
      const dp = tp - pitch;
      if (reduced) cutTo(dy, dp);
      else turn = startTurn(dy, dp);
    },
    get seated() {
      return seated;
    },
    canFace: (x, z) => !seated || !outsideSeat({ yaw: yawOf(x - pos.x, z - pos.z), pitch: 0 }, seatFront),
    apply(a) {
      if (disposed) return;
      switch (a.type) {
        case "move":
          move = { x: a.x, z: a.z };
          if (a.x !== 0 || a.z !== 0) {
            turn = null;
            seated = false;
          }
          if ((a.x !== 0 || a.z !== 0) && route) cancelRoute();
          return;
        case "look": {
          const k = a.from === "touch" ? touchSens : sens;
          lookBy(-a.dx * k, (invertY ? a.dy : -a.dy) * k);
          return;
        }
        case "turn":
          lookBy(a.yaw, a.pitch);
          return;
        case "run":
          if (!sprintToggle) {
            if (!a.undo) runHeld = a.on;
          } else if (a.on) {
            runFlipped = !a.look;
            if (runFlipped) runHeld = !runHeld;
          } else if (a.undo && runFlipped) {
            runHeld = !runHeld;
            runFlipped = false;
          }
          return;
        case "crouch":
          crouch = a.on;
          return;
        case "peek":
          peekTarget = a.dir;
          return;
        case "flash":
          hands.toggleFlash();
          return;
        case "interact":
          if (a.down) hands.reach();
          return;
        default:
          return;
      }
    },
    pickAt(nx, ny, slop) {
      if (disposed || panel) return null;
      ndc.set(nx, ny);
      const seen = seenAt(ndc, slop);
      if (!seen || !pickTarget(seen, pos)?.inReach) return null;
      return layer.objects.find((o) => o.id === seen.id) ?? null;
    },
    tap(nx, ny, run, slop) {
      if (disposed) return;
      ndc.set(nx, ny);
      // objetos primeiro (habilitados, visíveis e não encobertos)
      const seen = seenAt(ndc, slop);
      const picked = seen && layer.objects.find((o) => o.id === seen.id);
      if (seen && picked) {
        if (pickTarget(seen, pos)?.inReach) {
          opts.onAct?.(picked);
          hands.reach();
          return;
        }
        if (picked.place !== place && isOpen(picked.place)) {
          void goPlace(picked.place, true);
          return;
        }
      }
      // o raio do próprio toque (a folga deixa o do raycaster em outro ponto)
      raycaster.setFromCamera(ndc, camera);
      if (!raycaster.ray.intersectPlane(floorPlane, hit)) return;
      if (hit.distanceTo(camera.position) > 8) return;
      void walkToPoint(hit.x, hit.z, run);
    },
    setFocusPose(p) {
      focusPose = p && [p.x, p.y, p.z, p.yaw, p.pitch].every(Number.isFinite) ? { ...p } : null;
      applyCamera();
    },
    debugPose(p) {
      pose = p && [p.x, p.y, p.z, p.yaw, p.pitch].every(Number.isFinite) ? { ...p } : null;
      applyCamera();
    },
    setHandsVisible(v) {
      hands.setVisible(v);
    },
    stopRun,
    setPanel(open) {
      panel = open;
      if (open) {
        stopRun();
        aiming = false;
        aimedId = null;
        aimTarget = null;
        aim = createAim();
        if (!settlingIntoSeat()) turn = null;
      }
    },
    dispose() {
      if (disposed) return;
      cancelRoute();
      endCut();
      disposed = true;
      media?.removeEventListener?.("change", onMedia);
      hands.dispose();
    },
  };
  return player;
}
