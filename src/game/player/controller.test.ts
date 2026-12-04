import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { cinzaLayer } from "../layers/cinza";
import type { LayerInstance, Own } from "../layers/types";
import type { MaterialKit } from "../render/materials";
import type { Engine } from "../runtime/engine";
import { DEFAULT_SETTINGS, initialSave } from "../save/schema";
import { autoTurnSeconds, createPlayer, PLAYER } from "./controller";
import { ANTESSALA_GRAPH, SOFA_FRONT, SOFA_SEATED_LOOK } from "../layers/antessala/places";
import { silentAudio } from "../audio/types";

// Controlador sobre um engine falso (objetos three de verdade, sem WebGL) e a sala cinza carregada com um kit
// falso (sem canvas). O tempo anda só pelo `update(dt)` do teste.

function fakeKit(): MaterialKit {
  return {
    phong: (o) => new THREE.MeshPhongMaterial(o),
    basic: (o) => new THREE.MeshBasicMaterial(o),
    baked: (m: THREE.Material) => m,
    texture: () => new THREE.CanvasTexture(undefined as unknown as HTMLCanvasElement),
    dispose: () => {},
  };
}

async function world() {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(62, 1.6, 0.02, 60);
  camera.rotation.order = "YXZ";
  scene.add(camera);
  const kit = fakeKit();
  const fades: number[] = [];
  const engine = { three: THREE, scene, camera, kit, setFade: (v: number) => fades.push(v) } as unknown as Engine;
  const own = Object.assign(<T,>(r: T) => r, { add() {} }) as unknown as Own;
  const save = { get: () => initialSave(0), patch() {}, reset() {}, wipeGame() {} };
  const layer: LayerInstance = await cinzaLayer.load(
    { three: THREE, scene, camera, kit, audio: silentAudio, say() {}, save, post: { mode() {}, glitch() {}, fade() {}, reset() {} } },
    new AbortController().signal,
    own,
  );
  // a sala na cena (o raycast da mira usa as matrizes do mundo)
  layer.enter(save.get());
  scene.updateMatrixWorld(true);
  return { engine, layer, camera, save };
}

/** Anda `seconds` em passos de 50 ms (o teto de dt do relógio). */
function run(player: { update(dt: number): void }, seconds: number) {
  for (let t = 0; t < seconds - 1e-9; t += 0.05) player.update(0.05);
}

describe("controlador · velocidade", () => {
  it("anda 1,4 m/s e aperta o passo a 2,2 m/s", async () => {
    const { engine, layer } = await world();
    const p = createPlayer(engine, layer, DEFAULT_SETTINGS);
    p.placeAt("entrada");
    const a = p.position;
    p.apply({ type: "move", x: 0, z: -1 });
    run(p, 0.25); // a partida (0,15 s) fica fora da medida
    const a2 = p.position;
    run(p, 0.5);
    const b0 = p.position;
    expect(Math.hypot(b0.x - a2.x, b0.z - a2.z)).toBeCloseTo(PLAYER.walk * 0.5, 2);
    expect(Math.hypot(b0.x - a.x, b0.z - a.z)).toBeLessThan(PLAYER.walk * 0.75);
    p.apply({ type: "run", on: true });
    run(p, 0.25);
    const b = p.position;
    run(p, 0.5);
    const c = p.position;
    expect(Math.hypot(c.x - b.x, c.z - b.z)).toBeCloseTo(PLAYER.run * 0.5, 2);
    p.dispose();
  });

  it("soltar o agachar com Shift ainda segurado volta a correr sem reapertar", async () => {
    const { engine, layer } = await world();
    const p = createPlayer(engine, layer, DEFAULT_SETTINGS);
    p.placeAt("entrada");
    p.apply({ type: "run", on: true });
    p.apply({ type: "crouch", on: true });
    p.apply({ type: "move", x: 0, z: -1 });
    run(p, 0.2);
    const a = p.position;
    run(p, 0.25);
    const b0 = p.position;
    expect(Math.hypot(b0.x - a.x, b0.z - a.z), "agachado anda devagar").toBeCloseTo(PLAYER.crouchSpeed * 0.25, 2);
    p.apply({ type: "crouch", on: false });
    run(p, 0.2);
    const b = p.position;
    run(p, 0.25);
    const c = p.position;
    expect(Math.hypot(c.x - b.x, c.z - b.z), "de pé com Shift: corre").toBeCloseTo(PLAYER.run * 0.25, 2);
    p.dispose();
  });
});

describe("controlador · andar com aceleração (V0.3.1, R1)", () => {
  /** Sem colisores: linha reta livre, para medir velocidade quadro a quadro. */
  async function open(settings = DEFAULT_SETTINGS) {
    const w = await world();
    const p = createPlayer(w.engine, { ...w.layer, colliders: [] }, settings);
    p.placeAt("entrada");
    return { ...w, p };
  }
  const STEP = 0.005;
  /** Avança `seconds` em passos de 5 ms e devolve a velocidade (m/s) do último. */
  function speedAt(p: ReturnType<typeof createPlayer>, seconds: number) {
    let v = 0;
    for (let k = 0; k < Math.round(seconds / STEP); k++) {
      const a = p.position;
      p.update(STEP);
      v = Math.hypot(p.position.x - a.x, p.position.z - a.z) / STEP;
    }
    return v;
  }

  it("acelera de 0 a 1,4 m/s em 0,15 s", async () => {
    const { p } = await open();
    p.apply({ type: "move", x: 0, z: -1 });
    expect(speedAt(p, STEP), "o 1º quadro não sai na velocidade cheia").toBeLessThan(0.3);
    const half = speedAt(p, 0.075 - STEP);
    expect(half).toBeLessThan(1.2);
    expect(half, "ease-out: na metade do tempo já passou da metade da velocidade").toBeGreaterThan(0.7);
    const full = speedAt(p, 0.075);
    expect(full).toBeGreaterThanOrEqual(1.38);
    expect(full).toBeLessThanOrEqual(1.4 + 1e-6);
    expect(speedAt(p, 0.3)).toBeCloseTo(1.4, 6);
    p.dispose();
  });

  it("para em ≤ 0,10 s ao soltar", async () => {
    const { p } = await open();
    p.apply({ type: "move", x: 0, z: -1 });
    speedAt(p, 0.4);
    p.apply({ type: "move", x: 0, z: 0 });
    const early = speedAt(p, 0.02);
    expect(early, "não trava seco").toBeGreaterThan(0.4);
    expect(early).toBeLessThan(1.4);
    speedAt(p, 0.08);
    const at = p.position;
    speedAt(p, 0.3);
    expect(Math.hypot(p.position.x - at.x, p.position.z - at.z)).toBeLessThan(1e-9);
    p.dispose();
  });

  it("rápido é 2,2 m/s", async () => {
    const { p } = await open();
    p.apply({ type: "run", on: true });
    p.apply({ type: "move", x: 0, z: -1 });
    speedAt(p, 0.2);
    expect(speedAt(p, 0.1)).toBeCloseTo(2.2, 6);
    expect(PLAYER.run).toBe(2.2);
    p.dispose();
  });

  it("o deslocamento não depende do tamanho do quadro", async () => {
    const dist = async (dt: number) => {
      const { p } = await open();
      const a = p.position;
      p.apply({ type: "move", x: 0, z: -1 });
      for (let k = 0; k < Math.round(0.6 / dt); k++) p.update(dt);
      const d = Math.hypot(p.position.x - a.x, p.position.z - a.z);
      p.dispose();
      return d;
    };
    expect(await dist(0.05)).toBeCloseTo(await dist(0.005), 6);
  });
});

describe("controlador · balanço preso ao passo (V0.3.1, R2)", () => {
  const DT = 1 / 60;
  type Sample = { y: number; x: number; roll: number; step: boolean };
  async function walk(opts: { fast?: boolean; metres?: number; settings?: typeof DEFAULT_SETTINGS } = {}) {
    const w = await world();
    let stepped = false;
    let steps = 0;
    const audio = { ...silentAudio, step: () => ((stepped = true), void steps++) };
    const p = createPlayer(w.engine, { ...w.layer, colliders: [] }, opts.settings ?? DEFAULT_SETTINGS, { audio });
    p.placeAt("entrada");
    const start = p.position;
    const samples: Sample[] = [];
    if (opts.fast) p.apply({ type: "run", on: true });
    p.apply({ type: "move", x: 0, z: -1 });
    for (let k = 0; k < 2000 && Math.hypot(p.position.x - start.x, p.position.z - start.z) < (opts.metres ?? 10); k++) {
      stepped = false;
      p.update(DT);
      const yaw = w.camera.rotation.y;
      const pos = p.position;
      // deslocamento lateral: a parte da câmera na direita do olhar
      const x = (w.camera.position.x - pos.x) * Math.cos(yaw) - (w.camera.position.z - pos.z) * Math.sin(yaw);
      samples.push({ y: w.camera.position.y - PLAYER.eye, x, roll: w.camera.rotation.z, step: stepped });
    }
    return { ...w, p, samples, steps: () => steps };
  }
  const minima = (s: Sample[], depth: number) => s.filter((v, i) => i > 0 && i < s.length - 1 && v.y < s[i - 1].y && v.y <= s[i + 1].y && v.y < -depth / 2).length;

  for (const [name, fast, depth] of [["andando", false, 0.014], ["rápido", true, 0.022]] as const) {
    it(`em 10 m andados, descidas do balanço = passos tocados ±1 (${name})`, async () => {
      const { p, samples, steps } = await walk({ fast });
      expect(steps()).toBeGreaterThan(8);
      expect(Math.abs(minima(samples, depth) - steps()), `descidas ${minima(samples, depth)} × passos ${steps()}`).toBeLessThanOrEqual(1);
      // no instante do som a cabeça está no fundo da descida
      for (const s of samples.filter((v) => v.step)) expect(s.y).toBeLessThan(-depth * 0.95);
      const ys = samples.map((v) => v.y);
      expect(Math.min(...ys)).toBeCloseTo(-depth, 3);
      expect(Math.max(...ys)).toBeLessThanOrEqual(0.0031);
      expect(Math.max(...samples.map((v) => Math.abs(v.x)))).toBeCloseTo(depth * 0.45, 3);
      const roll = Math.max(...samples.map((v) => Math.abs(v.roll)));
      expect(roll).toBeGreaterThan(0);
      expect(roll).toBeLessThanOrEqual((0.2 * Math.PI) / 180 + 1e-9);
      p.dispose();
    });
  }

  it("o lado alterna a cada passo (um ciclo lateral a cada dois)", async () => {
    const { p, samples } = await walk({ metres: 6 });
    const sides: number[] = [];
    let peak = 0;
    for (const s of samples) {
      if (Math.abs(s.x) > Math.abs(peak)) peak = s.x;
      if (s.step) {
        sides.push(Math.sign(peak));
        peak = 0;
      }
    }
    const tail = sides.slice(1);
    expect(tail.length).toBeGreaterThan(3);
    tail.forEach((v, i) => i > 0 && expect(v).toBe(-tail[i - 1]));
    p.dispose();
  });

  it("parado: só a respiração, 3 mm a 0,22 Hz", async () => {
    const w = await world();
    const p = createPlayer(w.engine, w.layer, DEFAULT_SETTINGS);
    p.placeAt("entrada");
    const ys: number[] = [];
    for (let k = 0; k < 20 * 60; k++) {
      p.update(DT);
      ys.push(w.camera.position.y - PLAYER.eye);
    }
    expect(Math.max(...ys)).toBeCloseTo(0.003, 5);
    expect(Math.min(...ys)).toBeCloseTo(-0.003, 5);
    const ups = ys.filter((v, i) => i > 0 && ys[i - 1] < 0 && v >= 0).length;
    expect(ups).toBeGreaterThanOrEqual(3);
    expect(ups).toBeLessThanOrEqual(5); // 0,22 Hz × 20 s = 4,4
    p.dispose();
  });

  it("parar assenta o balanço sem salto", async () => {
    const { p, camera } = await walk({ metres: 1.3 });
    p.apply({ type: "move", x: 0, z: 0 });
    let prev = camera.position.y;
    for (let k = 0; k < 60; k++) {
      p.update(DT);
      expect(Math.abs(camera.position.y - prev)).toBeLessThan(0.004);
      prev = camera.position.y;
    }
    expect(Math.abs(camera.rotation.z)).toBeLessThan(1e-9);
    p.dispose();
  });

  it("bob desligado ou reduzido: deslocamento 0", async () => {
    const check = async (settings: typeof DEFAULT_SETTINGS) => {
      const { p, samples, steps } = await walk({ metres: 3, settings });
      expect(steps(), "os passos seguem soando").toBeGreaterThan(2);
      for (const s of samples) {
        expect(s.y).toBe(0);
        expect(Math.abs(s.x)).toBeLessThan(1e-12);
        expect(Math.abs(s.roll)).toBe(0);
      }
      p.dispose();
    };
    await check({ ...DEFAULT_SETTINGS, bob: false });
    const mq = Object.assign(new EventTarget(), { matches: true });
    const g = globalThis as unknown as { window?: unknown };
    const had = "window" in g;
    const prev = g.window;
    g.window = { matchMedia: () => mq };
    try {
      await check(DEFAULT_SETTINGS);
    } finally {
      if (had) g.window = prev;
      else delete g.window;
    }
  });
});

describe("controlador · passos (T13)", () => {
  /** Mundo com um áudio que só conta os passos (e o peso e a superfície de cada um). */
  async function stepping() {
    const w = await world();
    const steps: { surface: string; scale?: number }[] = [];
    const audio = { ...silentAudio, step: (surface: string, scale?: number) => steps.push({ surface, scale }) };
    const p = createPlayer(w.engine, w.layer, DEFAULT_SETTINGS, { audio: audio as typeof silentAudio });
    p.placeAt("entrada");
    return { p, steps };
  }

  it("parado não há passo; andando, um a cada ~0,55 s (a passada), pela distância e não pelo balanço", async () => {
    const { p, steps } = await stepping();
    run(p, 2);
    expect(steps).toHaveLength(0);
    p.apply({ type: "move", x: 0, z: -1 });
    run(p, 2.2); // 3,08 m a 1,4 m/s
    // o 1º vem depois de meia passada (0,385 m): 0,385 + n·0,77 ≤ 3,08 → 4 passos
    expect(steps.length).toBe(4);
    p.dispose();
  });

  it("correr dá mais passos por segundo que andar, e agachado, menos", async () => {
    const walk = await stepping();
    walk.p.apply({ type: "move", x: 0, z: -1 });
    run(walk.p, 1.5);
    const run_ = await stepping();
    run_.p.apply({ type: "run", on: true });
    run_.p.apply({ type: "move", x: 0, z: -1 });
    run(run_.p, 1.5);
    const crouch = await stepping();
    crouch.p.apply({ type: "crouch", on: true });
    crouch.p.apply({ type: "move", x: 0, z: -1 });
    run(crouch.p, 1.5);
    expect(run_.steps.length).toBeGreaterThan(walk.steps.length);
    expect(crouch.steps.length).toBeLessThan(walk.steps.length);
    expect(run_.steps[0].scale).toBeGreaterThan(1);
    expect(crouch.steps[0].scale).toBeLessThan(1);
    for (const x of [walk, run_, crouch]) x.p.dispose();
  });

  it("encostado na parede (sem sair do lugar) não faz passos", async () => {
    const { p, steps } = await stepping();
    p.apply({ type: "move", x: 0, z: 1 }); // empurra para trás até a parede segurar
    run(p, 12);
    const at = steps.length;
    run(p, 3);
    expect(steps.length).toBe(at);
    p.dispose();
  });

  it("a viagem de lugar a lugar também faz passos, sobre a superfície sob os pés", async () => {
    const { p, steps } = await stepping();
    void p.goTo("mesa");
    run(p, 6);
    expect(steps.length).toBeGreaterThan(0);
    expect(steps.every((s) => ["granilite", "tapete"].includes(s.surface))).toBe(true);
    p.dispose();
  });
});

describe("controlador · lugares", () => {
  it("em viagem o lugar é null; ao chegar, é o destino e a promessa resolve true", async () => {
    const { engine, layer } = await world();
    const p = createPlayer(engine, layer, DEFAULT_SETTINGS);
    p.placeAt("entrada");
    expect(p.place).toBe("entrada");
    const arrived = p.goTo("mesa");
    p.update(0.05);
    expect(p.place).toBeNull();
    run(p, 6);
    await expect(arrived).resolves.toBe(true);
    expect(p.place).toBe("mesa");
    p.dispose();
  });

  it("mexer-se cancela a viagem (resolve false)", async () => {
    const { engine, layer } = await world();
    const p = createPlayer(engine, layer, DEFAULT_SETTINGS);
    p.placeAt("entrada");
    const trip = p.goTo("porta");
    run(p, 0.3);
    p.apply({ type: "move", x: 1, z: 0 });
    await expect(trip).resolves.toBe(false);
    p.dispose();
  });
});

describe("controlador · foto de referência", () => {
  it("parado em `still`, a câmera não respira nem balança, mesmo com o relógio andando", async () => {
    const { engine, layer, camera } = await world();
    const p = createPlayer(engine, layer, DEFAULT_SETTINGS, { still: true });
    p.placeAt("entrada");
    const first = camera.position.clone();
    const rot = camera.rotation.clone();
    for (let i = 0; i < 40; i++) p.update(0.05);
    expect(camera.position.toArray()).toEqual(first.toArray());
    expect(camera.rotation.toArray()).toEqual(rot.toArray());
    p.dispose();
  });

  it("sem `still`, a respiração mexe a câmera (o teste acima não passaria por acaso)", async () => {
    const { engine, layer, camera } = await world();
    const p = createPlayer(engine, layer, DEFAULT_SETTINGS);
    p.placeAt("entrada");
    const first = camera.position.y;
    for (let i = 0; i < 20; i++) p.update(0.05);
    expect(camera.position.y).not.toBe(first);
    p.dispose();
  });
});

describe("controlador · mira e ajustes (rodada 4)", () => {
  /** Da mesa, olhando para o tampo (pitch −0,8). */
  async function atTable() {
    const w = await world();
    const p = createPlayer(w.engine, w.layer, DEFAULT_SETTINGS, { save: w.save.get });
    p.placeAt("mesa");
    p.apply({ type: "look", dx: 0, dy: (0.8 - 0.42) / PLAYER.sensitivity });
    return { ...w, p };
  }

  it("mirando um objeto habilitado ao alcance, a mão levanta depois das leituras da histerese; abrir painel baixa", async () => {
    const { p } = await atTable();
    p.update(0.05);
    expect(p.aiming).toBe(false);
    run(p, 0.5);
    expect(p.aiming).toBe(true);
    p.setPanel(true);
    expect(p.aiming).toBe(false);
    run(p, 0.5);
    expect(p.aiming).toBe(false);
    p.dispose();
  });

  it("objeto desabilitado no estado atual não conta como alvo", async () => {
    const { p, layer } = await atTable();
    for (const o of layer.objects) o.enabled = () => false;
    run(p, 0.6);
    expect(p.aiming).toBe(false);
    p.dispose();
  });

  it("desligar o balanço nos ajustes vale na hora para as mãos (movimento reduzido)", async () => {
    const { engine, layer } = await world();
    const p = createPlayer(engine, layer, DEFAULT_SETTINGS);
    expect(p.hands.state().reduced).toBe(false);
    p.updateSettings({ ...DEFAULT_SETTINGS, bob: false });
    expect(p.hands.state().reduced).toBe(true);
    p.updateSettings({ ...DEFAULT_SETTINGS, bob: true });
    expect(p.hands.state().reduced).toBe(false);
    p.dispose();
  });
});

describe("controlador · alvo (T9)", () => {
  it("expõe o id do alvo ao alcance; de longe (a mesa vista da entrada) há acerto mas não há alvo", async () => {
    const { engine, layer, camera } = await world();
    const near = createPlayer(engine, layer, DEFAULT_SETTINGS, { save: () => initialSave(0) });
    near.placeAt("mesa");
    near.apply({ type: "look", dx: 0, dy: (0.8 - 0.42) / PLAYER.sensitivity });
    run(near, 0.5);
    expect(near.aimedId).not.toBeNull();
    expect(["mesa", "bilhete", "caderno"]).toContain(near.aimedId);
    near.dispose();

    // da entrada, olhando para a mesa (2,5 m): o raio acerta a mesa, mas fora do alcance
    const far = createPlayer(engine, layer, DEFAULT_SETTINGS, { save: () => initialSave(0) });
    far.placeAt("entrada");
    far.lookAt(-1.15, 0.74, -1.3, 0);
    run(far, 1);
    expect(far.aimTarget).toEqual({ id: "mesa", inReach: false });
    expect(far.aimedId).toBeNull();
    expect(far.aiming).toBe(false);
    expect(camera.position.distanceTo(new THREE.Vector3(-1.15, 0.74, -1.3))).toBeGreaterThan(2.4);
    far.dispose();
  });

  it("objeto escondido ou encoberto não é acertado", async () => {
    const { engine, layer } = await world();
    const p = createPlayer(engine, layer, DEFAULT_SETTINGS, { save: () => initialSave(0) });
    p.placeAt("mesa");
    p.lookAt(-1.15, 0.8, -1.3, 0);
    run(p, 0.6);
    const seen = p.aimedId;
    expect(seen).not.toBeNull();
    for (const o of layer.objects) for (const r of o.roots) r.visible = false;
    run(p, 0.6);
    expect(p.aimedId).toBeNull();
    p.dispose();
  });

  it("lookAt vira o olhar em ~0,35 s até o ponto (e na hora com duração 0)", async () => {
    const { engine, layer, camera } = await world();
    const p = createPlayer(engine, layer, DEFAULT_SETTINGS, { still: true });
    p.placeAt("entrada");
    const target = new THREE.Vector3(1.6, 1.2, 0.2);
    const dir = () => {
      const f = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
      return f.dot(target.clone().sub(camera.position).normalize());
    };
    const before = dir();
    p.lookAt(target.x, target.y, target.z);
    p.update(0.05);
    const mid = dir();
    expect(mid).toBeGreaterThan(before);
    run(p, 0.5);
    expect(dir()).toBeGreaterThan(0.999);
    // duração 0: instantâneo
    p.placeAt("entrada");
    p.lookAt(target.x, target.y, target.z, 0);
    p.update(0.001);
    expect(dir()).toBeGreaterThan(0.999);
    p.dispose();
  });

  it("mexer o mouse durante a virada assume o olhar (a virada cede)", async () => {
    const { engine, layer, camera } = await world();
    const p = createPlayer(engine, layer, DEFAULT_SETTINGS, { still: true });
    p.placeAt("entrada");
    p.lookAt(1.6, 1.2, 0.2);
    p.update(0.05);
    p.apply({ type: "look", dx: 200, dy: 0 });
    p.update(0.001);
    const yawAfterInput = camera.rotation.y;
    run(p, 0.5);
    expect(camera.rotation.y).toBeCloseTo(yawAfterInput, 3);
    p.dispose();
  });

  it("expõe movimento reduzido da preferência do sistema", async () => {
    const { engine, layer } = await world();
    const mq = Object.assign(new EventTarget(), { matches: true });
    const g = globalThis as unknown as { window?: unknown };
    const had = "window" in g;
    const prev = g.window;
    g.window = { matchMedia: () => mq };
    try {
      const p = createPlayer(engine, layer, DEFAULT_SETTINGS);
      expect(p.reduced).toBe(true);
      mq.dispatchEvent(Object.assign(new Event("change"), { matches: false }));
      expect(p.reduced).toBe(false);
      p.dispose();
    } finally {
      if (had) g.window = prev;
      else delete g.window;
    }
  });
});

describe("controlador · preferência do sistema (rodada 5)", () => {
  it("mudar prefers-reduced-motion com o jogo aberto chega às mãos (e o ouvinte sai no dispose)", async () => {
    const { engine, layer } = await world();
    const mq = Object.assign(new EventTarget(), { matches: false });
    const g = globalThis as unknown as { window?: unknown };
    const had = "window" in g;
    const prev = g.window;
    g.window = { matchMedia: () => mq };
    try {
      const p = createPlayer(engine, layer, DEFAULT_SETTINGS);
      expect(p.hands.state().reduced).toBe(false);
      mq.matches = true;
      mq.dispatchEvent(Object.assign(new Event("change"), { matches: true }));
      expect(p.hands.state().reduced).toBe(true);
      mq.dispatchEvent(Object.assign(new Event("change"), { matches: false }));
      expect(p.hands.state().reduced).toBe(false);
      p.dispose();
      // depois do dispose o ouvinte não age mais
      mq.dispatchEvent(Object.assign(new Event("change"), { matches: true }));
      expect(p.hands.state().reduced).toBe(false);
    } finally {
      if (had) g.window = prev;
      else delete g.window;
    }
  });
});

describe("controlador · inércia da mão ao virar (T14)", () => {
  const SENS = PLAYER.sensitivity;
  /** Gira `rad` radianos (para a esquerda, + yaw) em `frames` quadros de 1/60 s pelo `look`, como o mouse. */
  function spin(p: ReturnType<typeof createPlayer>, rad: number, frames: number) {
    for (let k = 0; k < frames; k++) {
      p.apply({ type: "look", dx: -rad / frames / SENS, dy: 0 });
      p.update(1 / 60);
    }
  }
  const idle = (p: ReturnType<typeof createPlayer>, seconds: number) => {
    for (let k = 0; k < seconds * 60; k++) p.update(1 / 60);
  };

  it("girar rápido faz a mão atrasar (oposta ao giro) e depois voltar ao centro; parado é zero", async () => {
    const { engine, layer } = await world();
    const p = createPlayer(engine, layer, DEFAULT_SETTINGS);
    p.placeAt("entrada");
    idle(p, 0.3);
    expect(p.hands.state().inertia).toEqual({ yaw: 0, pitch: 0 });
    let peak = 0;
    for (let k = 0; k < 9; k++) {
      p.apply({ type: "look", dx: -0.06 / SENS, dy: 0 }); // ~3,6 rad/s por 0,15 s
      p.update(1 / 60);
      peak = Math.min(peak, p.hands.state().inertia.yaw);
    }
    for (let k = 0; k < 20; k++) {
      p.update(1 / 60);
      peak = Math.min(peak, p.hands.state().inertia.yaw);
    }
    expect(peak).toBeLessThan(-0.03);
    expect(peak).toBeGreaterThan(-0.2);
    idle(p, 1.5);
    expect(Math.abs(p.hands.state().inertia.yaw)).toBeLessThan(1e-3);
    p.dispose();
  });

  it("virar para a direita inverte o sinal, e o pitch tem o seu eixo", async () => {
    const { engine, layer } = await world();
    const p = createPlayer(engine, layer, DEFAULT_SETTINGS);
    p.placeAt("entrada");
    idle(p, 0.2);
    spin(p, -0.4, 9);
    expect(p.hands.state().inertia.yaw).toBeGreaterThan(0.02);
    idle(p, 1.5);
    for (let k = 0; k < 9; k++) {
      p.apply({ type: "look", dx: 0, dy: -0.04 / SENS }); // olhar para cima
      p.update(1 / 60);
    }
    expect(p.hands.state().inertia.pitch).toBeLessThan(-0.015);
    p.dispose();
  });

  it("pico absurdo do mouse (um quadro gigante) é limitado; teleporte (placeAt) não é giro", async () => {
    const { engine, layer } = await world();
    const p = createPlayer(engine, layer, DEFAULT_SETTINGS);
    p.placeAt("entrada");
    idle(p, 0.2);
    p.apply({ type: "look", dx: 1e5, dy: 0 });
    p.update(1 / 60);
    expect(Math.abs(p.hands.state().inertia.yaw)).toBeLessThanOrEqual(0.13);
    idle(p, 1.5);
    p.placeAt("mesa");
    p.update(1 / 60);
    p.update(1 / 60);
    expect(Math.abs(p.hands.state().inertia.yaw)).toBeLessThan(1e-4);
    p.dispose();
  });

  it("painel aberto: sem inércia visível mesmo girando", async () => {
    const { engine, layer } = await world();
    const p = createPlayer(engine, layer, DEFAULT_SETTINGS);
    p.placeAt("entrada");
    idle(p, 0.2);
    p.setPanel(true);
    idle(p, 0.8);
    spin(p, 0.6, 12);
    expect(p.hands.state().inertia.yaw).toBe(0);
    p.dispose();
  });

  it("balanço desligado (ou movimento reduzido): nenhuma inércia", async () => {
    const { engine, layer } = await world();
    const p = createPlayer(engine, layer, { ...DEFAULT_SETTINGS, bob: false });
    p.placeAt("entrada");
    idle(p, 0.2);
    spin(p, 0.6, 9);
    expect(p.hands.state().inertia.yaw).toBe(0);
    p.dispose();
  });

  it("modo still: nenhuma inércia (as referências não mudam)", async () => {
    const { engine, layer } = await world();
    const p = createPlayer(engine, layer, DEFAULT_SETTINGS, { still: true });
    p.placeAt("entrada");
    spin(p, 0.6, 9);
    expect(p.hands.state().inertia.yaw).toBe(0);
    p.dispose();
  });
});

describe("controlador · sentar e virar (V0.2.3, controles R3/R4)", () => {
  it("duração do giro automático: max(0,35 s; ângulo / 4 rad/s), teto 0,9 s", () => {
    expect(autoTurnSeconds(0.2)).toBeCloseTo(0.35, 6);
    expect(autoTurnSeconds(Math.PI)).toBeCloseTo(Math.PI / 4, 6);
    expect(autoTurnSeconds(10)).toBeCloseTo(0.9, 6);
  });

  const lookDot = (camera: THREE.PerspectiveCamera, target: THREE.Vector3) =>
    new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).dot(target.clone().sub(camera.position).normalize());

  it("sentar com um ponto: olho a 1,12 ± 0,01 m em ≤ 0,8 s e o olhar chega ao ponto na duração da R4 (smoothstep)", async () => {
    const { engine, layer, camera } = await world();
    const p = createPlayer(engine, layer, DEFAULT_SETTINGS, { still: true });
    p.placeAt("entrada");
    const start = camera.rotation.y;
    // atrás: giro de ~180° (0,79 s)
    const back = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).multiplyScalar(-3).add(camera.position);
    const target = new THREE.Vector3(back.x, PLAYER.seatedEye, back.z);
    p.setSeated(true, { x: target.x, y: target.y, z: target.z });
    expect(p.seated).toBe(true);
    const dur = autoTurnSeconds(Math.PI);
    run(p, 0.2);
    const early = Math.abs(camera.rotation.y - start);
    // smoothstep: aos 0,2 s de 0,79 s o giro anda menos que a fração do tempo
    expect(early).toBeGreaterThan(0.01);
    expect(early).toBeLessThan(Math.PI * (0.2 / dur));
    run(p, 0.6);
    expect(Math.abs(camera.position.y - PLAYER.seatedEye)).toBeLessThanOrEqual(0.01);
    expect(lookDot(camera, target)).toBeGreaterThan(0.999);
    p.dispose();
  });

  it("o giro ao sentar cede ao olhar da pessoa e com movimento reduzido é corte", async () => {
    const { engine, layer, camera } = await world();
    const p = createPlayer(engine, layer, DEFAULT_SETTINGS, { still: true });
    p.placeAt("entrada");
    p.setSeated(true, { x: 1.6, y: 1.2, z: 0.2 });
    p.update(0.05);
    p.apply({ type: "look", dx: 200, dy: 0 });
    p.update(0.001);
    const after = camera.rotation.y;
    run(p, 0.9);
    expect(camera.rotation.y).toBeCloseTo(after, 3);
    p.dispose();

    const mq = Object.assign(new EventTarget(), { matches: true });
    const g = globalThis as unknown as { window?: unknown };
    const had = "window" in g;
    const prev = g.window;
    g.window = { matchMedia: () => mq };
    try {
      const q = createPlayer(engine, layer, DEFAULT_SETTINGS, { still: true });
      q.placeAt("entrada");
      const t = new THREE.Vector3(1.6, 1.2, 0.2);
      q.setSeated(true, { x: t.x, y: t.y, z: t.z });
      const at = q.position;
      q.update(0.001);
      // o rumo chega no mesmo quadro (corte); a altura do olho desce depois, e então o olhar bate no ponto
      expect(camera.rotation.y).toBeCloseTo(Math.atan2(-(t.x - at.x), -(t.z - at.z)), 5);
      run(q, 1);
      expect(lookDot(camera, t)).toBeGreaterThan(0.999);
      q.dispose();
    } finally {
      if (had) g.window = prev;
      else delete g.window;
    }
  });
});

describe("controlador · sentado (V0.3.1, R9)", () => {
  const SENS = PLAYER.sensitivity;
  const FRONT = { x: 1, z: 0 };
  const FRONT_YAW = -Math.PI / 2;
  const deg = (r: number) => (r * 180) / Math.PI;
  async function sat() {
    const w = await world();
    const p = createPlayer(w.engine, w.layer, DEFAULT_SETTINGS, { still: true });
    p.placeAt("entrada");
    p.setSeated(true, { x: p.position.x + 2, y: PLAYER.seatedEye, z: p.position.z }, FRONT);
    run(p, 1);
    const look = (dx: number, dy: number) => {
      p.apply({ type: "look", dx: dx / SENS, dy: dy / SENS });
      p.update(0.001);
    };
    return { ...w, p, look };
  }

  it("o olhar não passa de ±100° da frente do assento nem de −45°/+60°", async () => {
    const { p, camera, look } = await sat();
    look(-10, -10); // tudo para a esquerda e para cima
    expect(deg(camera.rotation.y - FRONT_YAW)).toBeCloseTo(100, 4);
    expect(deg(camera.rotation.x)).toBeCloseTo(60, 4);
    look(10, 10);
    look(10, 10);
    expect(deg(camera.rotation.y - FRONT_YAW)).toBeCloseTo(-100, 4);
    expect(deg(camera.rotation.x)).toBeCloseTo(-45, 4);
    p.lookAt(p.position.x - 2, 3, p.position.z + 0.1, 0); // o ciclo para algo atrás do encosto
    expect(Math.abs(deg(camera.rotation.y - FRONT_YAW))).toBeLessThanOrEqual(100 + 1e-4);
    expect(deg(camera.rotation.x)).toBeLessThanOrEqual(60 + 1e-4);
    p.dispose();
  });

  it("o giro do ciclo vai pela frente do assento, quadro a quadro, nunca por trás do encosto", async () => {
    const { p, camera, look } = await sat();
    const rel = () => deg(camera.rotation.y - FRONT_YAW);
    look(-(95 * Math.PI) / 180, 0); // 95° à esquerda
    expect(rel()).toBeCloseTo(95, 4);
    // alvo a −95°: o caminho curto (170°) passaria por trás
    const yaw = FRONT_YAW - (95 * Math.PI) / 180;
    p.lookAt(p.position.x - Math.sin(yaw) * 2, PLAYER.seatedEye, p.position.z - Math.cos(yaw) * 2, 0.6);
    const seen: number[] = [];
    for (let k = 0; k < 16; k++) {
      p.update(0.05);
      seen.push(rel());
    }
    for (const v of seen) expect(Math.abs(v)).toBeLessThanOrEqual(100 + 1e-4);
    expect(seen.filter((v) => Math.abs(v) < 60).length, "amostras no meio do giro, pela frente").toBeGreaterThan(1);
    seen.forEach((v, i) => i > 0 && expect(v).toBeLessThanOrEqual(seen[i - 1] + 1e-6));
    expect(seen[seen.length - 1]).toBeCloseTo(-95, 3);
    p.dispose();
  });

  /** Chega ao sofá de verdade (de frente para ele, de costas para a frente do assento) e senta. */
  async function onSofa() {
    const w = await world();
    const p = createPlayer(w.engine, { ...w.layer, places: ANTESSALA_GRAPH, colliders: [] }, DEFAULT_SETTINGS, { still: true });
    p.placeAt("sofa");
    const front = Math.atan2(-SOFA_FRONT.x, -SOFA_FRONT.z);
    const rel = () => deg(Math.atan2(Math.sin(w.camera.rotation.y - front), Math.cos(w.camera.rotation.y - front)));
    expect(Math.abs(rel()), "o lugar olha para o encosto").toBeGreaterThan(140);
    p.setSeated(true, SOFA_SEATED_LOOK, SOFA_FRONT);
    run(p, 0.1);
    expect(Math.abs(rel())).toBeGreaterThan(100);
    const nudge = () => p.apply({ type: "look", dx: 1, dy: 0 });
    return { ...w, p, rel, nudge };
  }

  it("um olhar mínimo no meio do giro ao sentar não deixa o olhar preso fora do limite", async () => {
    const { p, rel, nudge } = await onSofa();
    nudge();
    run(p, 1);
    expect(Math.abs(rel())).toBeLessThanOrEqual(100 + 1e-4);
    p.dispose();
  });

  it("nem o mouse mexendo todo quadro, nem um painel aberto no meio do giro; dentro do limite o mouse volta a mandar", async () => {
    const moving = await onSofa();
    for (let k = 0; k < 20; k++) {
      moving.nudge();
      moving.p.update(0.05);
    }
    expect(Math.abs(moving.rel())).toBeLessThanOrEqual(100 + 1e-4);
    const before = moving.rel();
    moving.p.apply({ type: "look", dx: -0.2 / SENS, dy: 0 });
    moving.p.update(0.001);
    expect(Math.abs(moving.rel() - before)).toBeGreaterThan(5);
    moving.p.dispose();

    const panel = await onSofa();
    panel.p.setPanel(true);
    run(panel.p, 1);
    expect(Math.abs(panel.rel())).toBeLessThanOrEqual(100 + 1e-4);
    panel.p.dispose();

    const cycle = await onSofa();
    cycle.p.lookAt(-2.2, PLAYER.seatedEye, 1.0); // o ciclo pede algo atrás do encosto no meio do giro
    run(cycle.p, 1);
    expect(Math.abs(cycle.rel())).toBeLessThanOrEqual(100 + 1e-4);
    cycle.p.dispose();
  });

  it("levantar (movimento) devolve os limites de pé; uma viagem também levanta", async () => {
    const { p, camera, look } = await sat();
    p.apply({ type: "move", x: 0, z: -1 });
    p.apply({ type: "move", x: 0, z: 0 });
    expect(p.seated).toBe(false);
    look(10, 10);
    expect(deg(camera.rotation.x)).toBeCloseTo(deg(PLAYER.pitchMin), 3);
    p.setSeated(true, undefined, FRONT);
    void p.goTo("mesa");
    expect(p.seated).toBe(false);
    p.dispose();
  });

  it("sentar logo depois de andar não levanta pela inércia", async () => {
    const w = await world();
    const p = createPlayer(w.engine, w.layer, DEFAULT_SETTINGS);
    p.placeAt("entrada");
    p.apply({ type: "move", x: 0, z: -1 });
    run(p, 0.3);
    p.apply({ type: "move", x: 0, z: 0 });
    p.setSeated(true);
    const at = p.position;
    run(p, 0.5);
    expect(p.seated).toBe(true);
    expect(p.position).toEqual(at);
    p.dispose();
  });
});

describe("controlador · olhar sem giro não pedido (V0.3.2, R3/R4/R6/R8)", () => {
  const STEP = 0.005;
  const deg = (r: number) => (r * 180) / Math.PI;
  const rad = (d: number) => (d * Math.PI) / 180;
  const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
  async function open(settings = DEFAULT_SETTINGS, fades?: number[]) {
    const w = await world();
    if (fades) (w.engine as unknown as { setFade(v: number): void }).setFade = (v) => fades.push(v);
    const p = createPlayer(w.engine, { ...w.layer, colliders: [] }, settings, { still: true });
    p.placeAt("entrada");
    p.update(STEP);
    return { ...w, p, yaw: () => w.camera.rotation.y, pitch: () => w.camera.rotation.x };
  }
  /** Ponto a `dist` m cujo rumo está a `angle` (rad) do yaw dado. */
  const pointAt = (p: { position: { x: number; z: number } }, yaw: number, angle: number, dist = 1.2) => ({
    x: p.position.x - Math.sin(yaw + angle) * dist,
    z: p.position.z - Math.cos(yaw + angle) * dist,
  });
  async function turnSeconds(angle: number) {
    const w = await open();
    const y0 = w.yaw();
    const to = pointAt(w.p, y0, angle, 2);
    w.p.lookAt(to.x, PLAYER.eye + 2 * Math.tan(w.pitch()), to.z);
    let t = 0;
    while (Math.abs(wrapAngle(w.yaw() - (y0 + angle))) > 1e-7 && t < 2) {
      w.p.update(STEP);
      t += STEP;
    }
    w.p.dispose();
    return t;
  }

  it("giro automático de 180° dura 0,79 s ± 0,02; de 20°, 0,35 s", async () => {
    const half = await turnSeconds(rad(179.99));
    expect(Math.abs(half - 0.79), `180° levou ${half.toFixed(3)} s`).toBeLessThanOrEqual(0.02);
    const small = await turnSeconds(rad(20));
    expect(Math.abs(small - 0.35), `20° levou ${small.toFixed(3)} s`).toBeLessThanOrEqual(0.01);
  });

  it("movimento reduzido: o ciclo é um corte com escurecer de 0,12 s", async () => {
    const mq = Object.assign(new EventTarget(), { matches: true });
    const g = globalThis as unknown as { window?: unknown };
    const had = "window" in g;
    const prev = g.window;
    g.window = { matchMedia: () => mq };
    try {
      const fades: number[] = [];
      const w = await open(DEFAULT_SETTINGS, fades);
      const y0 = w.yaw();
      const to = pointAt(w.p, y0, rad(150), 2);
      w.p.lookAt(to.x, PLAYER.eye, to.z);
      expect(wrapAngle(w.yaw() - y0 - rad(150)), "corte: o rumo chega na hora").toBeCloseTo(0, 5);
      expect(fades.at(-1), "escurece no corte").toBe(0);
      run(w.p, 0.05);
      expect(fades.at(-1)).toBeGreaterThan(0);
      expect(fades.at(-1)).toBeLessThan(1);
      w.p.update(0.05);
      expect(fades.at(-1)).toBeLessThan(1);
      w.p.update(0.025);
      expect(fades.at(-1)).toBe(1);
      const n = fades.length;
      run(w.p, 0.2);
      expect(fades.length, "depois não mexe mais no escurecer").toBe(n);
      w.p.dispose();
    } finally {
      if (had) g.window = prev;
      else delete g.window;
    }
  });

  it("rota por toque: yaw no fim = yaw do início (destino a < 100°)", async () => {
    const w = await open();
    w.p.apply({ type: "look", dx: 0, dy: 300 }); // olhar para o chão
    w.p.update(STEP);
    const y0 = w.yaw();
    const p0 = w.pitch();
    const a = w.p.position;
    w.p.tap(-0.4, -0.5, false);
    let drift = 0;
    for (let k = 0; k < 800; k++) {
      w.p.update(STEP);
      drift = Math.max(drift, Math.abs(wrapAngle(w.yaw() - y0)), Math.abs(w.pitch() - p0));
    }
    expect(Math.hypot(w.p.position.x - a.x, w.p.position.z - a.z), "andou").toBeGreaterThan(0.3);
    expect(drift, "o olhar não se mexe em nenhum quadro").toBeLessThan(1e-9);
    w.p.dispose();
  });

  it("destino a 99° anda já, sem virar", async () => {
    const w = await open();
    const y0 = w.yaw();
    const a = w.p.position;
    const to = pointAt(w.p, y0, rad(-99));
    void w.p.walkTo(to.x, to.z);
    run(w.p, 0.2);
    expect(Math.hypot(w.p.position.x - a.x, w.p.position.z - a.z)).toBeGreaterThan(0.2);
    run(w.p, 1.5);
    expect(w.yaw()).toBeCloseTo(y0, 9);
    w.p.dispose();
  });

  it("destino a 150°: vira parado, depois anda", async () => {
    const w = await open();
    const y0 = w.yaw();
    const p0 = w.pitch();
    const a = w.p.position;
    const to = pointAt(w.p, y0, rad(150));
    const done = w.p.walkTo(to.x, to.z);
    run(w.p, 0.3);
    expect(w.p.position, "parado enquanto vira").toEqual(a);
    expect(deg(Math.abs(wrapAngle(w.yaw() - y0)))).toBeGreaterThan(20);
    expect(deg(Math.abs(wrapAngle(w.yaw() - y0)))).toBeLessThan(140);
    run(w.p, 0.3);
    expect(w.p.position, "150° / 4 rad/s = 0,65 s").toEqual(a);
    run(w.p, 0.15);
    expect(wrapAngle(w.yaw() - y0 - rad(150))).toBeCloseTo(0, 6);
    expect(Math.hypot(w.p.position.x - a.x, w.p.position.z - a.z)).toBeGreaterThan(0.05);
    run(w.p, 1.5);
    await expect(done).resolves.toBe(true);
    expect(w.p.position.x).toBeCloseTo(to.x, 1);
    expect(w.p.position.z).toBeCloseTo(to.z, 1);
    expect(wrapAngle(w.yaw() - y0 - rad(150))).toBeCloseTo(0, 6);
    expect(w.pitch()).toBeCloseTo(p0, 9);
    w.p.dispose();
  });

  it("look durante a rota muda o yaw e não cancela; só andar (WASD) cancela", async () => {
    const w = await open();
    const y0 = w.yaw();
    const to = pointAt(w.p, y0, 0);
    const done = w.p.walkTo(to.x, to.z);
    run(w.p, 0.2);
    w.p.apply({ type: "look", dx: -100, dy: 0 });
    w.p.update(STEP);
    expect(w.yaw() - y0).toBeCloseTo(100 * PLAYER.sensitivity, 9);
    run(w.p, 1.5);
    await expect(done).resolves.toBe(true);
    expect(w.p.position.x).toBeCloseTo(to.x, 1);
    expect(w.p.position.z).toBeCloseTo(to.z, 1);
    expect(w.yaw() - y0).toBeCloseTo(100 * PLAYER.sensitivity, 9);
    const back = w.p.walkTo(w.p.position.x + 0.8, w.p.position.z);
    w.p.apply({ type: "move", x: 0, z: -1 });
    await expect(back).resolves.toBe(false);
    w.p.dispose();
  });

  it("olhar no meio do giro de partida: o olhar é da pessoa e a rota segue", async () => {
    const w = await open();
    const y0 = w.yaw();
    const to = pointAt(w.p, y0, rad(150));
    const done = w.p.walkTo(to.x, to.z);
    run(w.p, 0.2);
    const mid = w.yaw();
    w.p.apply({ type: "look", dx: -100, dy: 0 });
    run(w.p, 1.5);
    await expect(done).resolves.toBe(true);
    expect(wrapAngle(w.yaw() - mid)).toBeCloseTo(100 * PLAYER.sensitivity, 9);
    expect(w.p.position.x).toBeCloseTo(to.x, 1);
    w.p.dispose();
  });

  it("lista: lugar a 150°, vira parado e depois anda", async () => {
    const w = await open();
    const mesa = w.layer.places.places.mesa;
    const start = w.p.position;
    const heading = Math.atan2(-(mesa.x - start.x), -(mesa.z - start.z));
    // olhar para um lado que deixa a mesa a 150°
    w.p.apply({ type: "turn", yaw: wrapAngle(heading - rad(150) - w.yaw()), pitch: 0 });
    w.p.update(STEP);
    const y0 = w.yaw();
    const done = w.p.goTo("mesa");
    run(w.p, 0.6);
    expect(w.p.position, "parado enquanto vira").toEqual(start);
    expect(deg(Math.abs(wrapAngle(w.yaw() - y0)))).toBeGreaterThan(100);
    run(w.p, 0.15);
    expect(wrapAngle(w.yaw() - heading), "virou para o destino").toBeCloseTo(0, 6);
    expect(Math.hypot(w.p.position.x - start.x, w.p.position.z - start.z)).toBeGreaterThan(0.05);
    run(w.p, 6);
    await expect(done).resolves.toBe(true);
    expect(w.p.place).toBe("mesa");
    expect(wrapAngle(w.yaw() - Math.atan2(-mesa.face.x, -mesa.face.z))).toBeCloseTo(0, 6);
    w.p.dispose();
  });

  it("ir a um lugar: anda sem girar e vira para a frente dele só na chegada, na velocidade da R4", async () => {
    const w = await open();
    const y0 = w.yaw();
    const mesa = w.layer.places.places.mesa;
    const face = Math.atan2(-mesa.face.x, -mesa.face.z);
    const p0 = w.pitch();
    const done = w.p.goTo("mesa");
    let arrivedAt = -1;
    let turnedAt = -1;
    let ended = -1;
    for (let k = 1; k <= 2000 && ended < 0; k++) {
      w.p.update(STEP);
      const here = Math.hypot(w.p.position.x - mesa.x, w.p.position.z - mesa.z) < 0.02;
      if (here && arrivedAt < 0) arrivedAt = k * STEP;
      if (!here) expect(w.yaw(), "andando, o olhar não gira").toBeCloseTo(y0, 9);
      if (turnedAt < 0 && Math.abs(wrapAngle(w.yaw() - y0)) > 1e-6) turnedAt = k * STEP;
      if (w.p.place === "mesa") ended = k * STEP;
    }
    await expect(done).resolves.toBe(true);
    expect(wrapAngle(w.yaw() - face)).toBeCloseTo(0, 6);
    expect(w.pitch()).toBeCloseTo(mesa.pitch, 6);
    const dur = autoTurnSeconds(Math.hypot(wrapAngle(face - y0), mesa.pitch - p0));
    expect(ended - arrivedAt).toBeGreaterThan(dur - 0.1);
    expect(ended - arrivedAt).toBeLessThan(dur + 0.1);
    w.p.dispose();
  });

  it("ir a um lugar olhando para outro lado no caminho: a chegada não desfaz; um tremor de 1 px não conta", async () => {
    const a = await open();
    const done = a.p.goTo("mesa");
    run(a.p, 0.2);
    a.p.apply({ type: "look", dx: 600, dy: 0 });
    a.p.update(STEP);
    const kept = a.yaw();
    run(a.p, 6);
    await expect(done).resolves.toBe(true);
    expect(a.p.place).toBe("mesa");
    expect(a.yaw()).toBeCloseTo(kept, 9);
    a.p.dispose();

    const b = await open();
    const mesa = b.layer.places.places.mesa;
    const again = b.p.goTo("mesa");
    run(b.p, 0.2);
    b.p.apply({ type: "look", dx: 1, dy: 0 });
    run(b.p, 6);
    await expect(again).resolves.toBe(true);
    expect(wrapAngle(b.yaw() - Math.atan2(-mesa.face.x, -mesa.face.z))).toBeCloseTo(0, 6);
    b.p.dispose();
  });

  it("base 0,0016 rad/px × ajuste no mouse; o toque tem a sensibilidade dele; as teclas, nenhuma", async () => {
    expect(PLAYER.sensitivity).toBe(0.0016);
    const w = await open({ ...DEFAULT_SETTINGS, sensitivity: 2, touchSensitivity: 0.5 });
    let y = w.yaw();
    const turned = (a: Parameters<typeof w.p.apply>[0]) => {
      w.p.apply(a);
      w.p.update(STEP);
      const d = w.yaw() - y;
      y = w.yaw();
      return d;
    };
    expect(turned({ type: "look", dx: -100, dy: 0 })).toBeCloseTo(0.32, 9);
    expect(turned({ type: "look", dx: -100, dy: 0, from: "touch" })).toBeCloseTo(0.08, 9);
    expect(turned({ type: "turn", yaw: 0.2, pitch: 0 })).toBeCloseTo(0.2, 9);
    w.p.updateSettings({ ...DEFAULT_SETTINGS, sensitivity: 1, touchSensitivity: 2 });
    expect(turned({ type: "look", dx: -100, dy: 0, from: "touch" })).toBeCloseTo(0.32, 9);
    w.p.dispose();
  });
});

describe("controlador · campo de visão", () => {
  it("abrir painel, sentar e correr não mudam camera.fov", async () => {
    const { engine, layer, camera } = await world();
    const p = createPlayer(engine, layer, DEFAULT_SETTINGS);
    p.placeAt("entrada");
    const fov = camera.fov;
    const seen = new Set<number>();
    const step = (seconds: number) => {
      for (let t = 0; t < seconds; t += 0.05) {
        p.update(0.05);
        seen.add(camera.fov);
      }
    };
    p.apply({ type: "run", on: true });
    p.apply({ type: "move", x: 0, z: -1 });
    step(1);
    p.apply({ type: "move", x: 0, z: 0 });
    p.setFocusPose({ x: 0, y: 1.3, z: 0, yaw: 0.4, pitch: -0.3 });
    step(1);
    p.setFocusPose(null);
    step(1);
    p.setSeated(true);
    step(1.5);
    p.setSeated(false);
    step(1);
    expect([...seen]).toEqual([fov]);
  });
});

describe("controlador · ajustes de movimento e controles (V0.3.6b)", () => {
  it("movimento 'reduzido' no jogo vale mesmo com o sistema em completo", async () => {
    const { engine, layer } = await world();
    const p = createPlayer(engine, layer, { ...DEFAULT_SETTINGS, motion: "reduced" });
    expect(p.reduced).toBe(true);
    expect(p.hands.state().reduced).toBe(true);
    p.updateSettings(DEFAULT_SETTINGS);
    expect(p.reduced).toBe(false);
    p.updateSettings({ ...DEFAULT_SETTINGS, motion: "reduced" });
    expect(p.reduced).toBe(true);
    p.dispose();
  });

  it("movimento 'completo' no jogo vence o sistema em reduzido", async () => {
    const g = globalThis as { window?: unknown };
    const before = g.window;
    g.window = { matchMedia: () => ({ matches: true, addEventListener() {}, removeEventListener() {} }) };
    try {
      const { engine, layer } = await world();
      const p = createPlayer(engine, layer, DEFAULT_SETTINGS);
      expect(p.reduced).toBe(true);
      p.updateSettings({ ...DEFAULT_SETTINGS, motion: "full" });
      expect(p.reduced).toBe(false);
      p.dispose();
    } finally {
      g.window = before;
    }
  });

  it("inverter vertical troca o sinal do olhar do mouse e do dedo, não o das teclas", async () => {
    const { engine, layer, camera } = await world();
    const p = createPlayer(engine, layer, { ...DEFAULT_SETTINGS, invertY: true });
    p.placeAt("entrada");
    for (const a of [{ type: "look", dx: 0, dy: 100 }, { type: "look", dx: 0, dy: 100, from: "touch" }] as const) {
      const before = camera.rotation.x;
      p.apply(a);
      p.update(0.05);
      expect(camera.rotation.x).toBeGreaterThan(before);
    }
    const before = camera.rotation.x;
    p.apply({ type: "turn", yaw: 0, pitch: -0.1 });
    p.update(0.05);
    expect(camera.rotation.x).toBeLessThan(before);
    p.dispose();
  });

  /** Velocidade andando para a frente a partir da entrada, em m/s. */
  const speedOf = (p: ReturnType<typeof createPlayer>) => {
    p.placeAt("entrada");
    p.apply({ type: "move", x: 0, z: -1 });
    run(p, 0.25);
    const a = p.position;
    run(p, 0.2);
    const b = p.position;
    p.apply({ type: "move", x: 0, z: 0 });
    return Math.hypot(b.x - a.x, b.z - a.z) / 0.2;
  };

  it("andar rápido 'alternar': um aperto liga, soltar não desliga, o próximo desliga; voltar a 'segurar' solta", async () => {
    const { engine, layer } = await world();
    const p = createPlayer(engine, layer, { ...DEFAULT_SETTINGS, sprintMode: "toggle" });
    const speed = () => speedOf(p);
    p.apply({ type: "run", on: true });
    p.apply({ type: "run", on: false });
    expect(speed()).toBeCloseTo(PLAYER.run, 1);
    p.apply({ type: "run", on: true });
    p.apply({ type: "run", on: false });
    expect(speed()).toBeCloseTo(PLAYER.walk, 1);
    p.apply({ type: "run", on: true });
    p.updateSettings(DEFAULT_SETTINGS);
    expect(speed()).toBeCloseTo(PLAYER.walk, 1);
    p.dispose();
  });

  it("andar rápido 'alternar': o Shift que virou olhar não alterna; o Shift de olhar das setas também não", async () => {
    const { engine, layer } = await world();
    const p = createPlayer(engine, layer, { ...DEFAULT_SETTINGS, sprintMode: "toggle" });
    const speed = () => speedOf(p);
    const lookWithShift = () => {
      p.apply({ type: "run", on: true });
      p.apply({ type: "run", on: false, undo: true });
      p.apply({ type: "run", on: false, undo: true });
      p.apply({ type: "run", on: false });
    };
    lookWithShift();
    expect(speed()).toBeCloseTo(PLAYER.walk, 1);
    // já correndo: olhar com Shift deixa como estava
    p.apply({ type: "run", on: true });
    p.apply({ type: "run", on: false });
    lookWithShift();
    expect(speed()).toBeCloseTo(PLAYER.run, 1);
    p.apply({ type: "run", on: true, look: true });
    p.apply({ type: "run", on: false, undo: true });
    expect(speed()).toBeCloseTo(PLAYER.run, 1);
    p.dispose();
  });

  it("andar rápido 'alternar': abrir painel e largar tudo desligam a corrida; em 'segurar' o Shift apertado fica", async () => {
    const { engine, layer } = await world();
    const p = createPlayer(engine, layer, { ...DEFAULT_SETTINGS, sprintMode: "toggle" });
    p.apply({ type: "run", on: true });
    p.setPanel(true);
    p.setPanel(false);
    expect(speedOf(p)).toBeCloseTo(PLAYER.walk, 1);
    p.apply({ type: "run", on: true });
    p.stopRun();
    expect(speedOf(p)).toBeCloseTo(PLAYER.walk, 1);
    p.updateSettings(DEFAULT_SETTINGS);
    p.apply({ type: "run", on: true });
    p.apply({ type: "run", on: false, undo: true });
    p.stopRun();
    expect(speedOf(p)).toBeCloseTo(PLAYER.run, 1);
    p.dispose();
  });

  it("inércia da mão desligada: virar não mexe a mão", async () => {
    const { engine, layer } = await world();
    const p = createPlayer(engine, layer, { ...DEFAULT_SETTINGS, inertia: false });
    p.placeAt("entrada");
    run(p, 0.5);
    for (let i = 0; i < 6; i++) {
      p.apply({ type: "turn", yaw: 0.1, pitch: 0 });
      p.update(0.05);
    }
    expect(p.hands.state().inertia).toEqual({ yaw: 0, pitch: 0 });
    p.updateSettings(DEFAULT_SETTINGS);
    for (let i = 0; i < 6; i++) {
      p.apply({ type: "turn", yaw: 0.1, pitch: 0 });
      p.update(0.05);
    }
    expect(Math.abs(p.hands.state().inertia.yaw)).toBeGreaterThan(0.02);
    p.dispose();
  });
});
