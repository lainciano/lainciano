import type * as THREE from "three";
import type { Box2 } from "../../world/collision";
import type { ActApi, Doc, GameCtx, InteractiveObject, Layer, LayerInstance, LayerPuzzle, Own } from "../types";
import { debugEnabled } from "../../runtime/debug";
import { createMaker, DOOR_HINGE, DOOR_LEAK } from "./models";
import { CINZA_GRAPH, DOOR_FLAG, FURNITURE_COLLIDERS, RUG, WALL_COLLIDERS } from "./places";
import { cinzaPatch, cinzaPuzzle, cinzaSteps, doorHold, DOOR_TARGET, KEY_ITEM, readCinza, type CinzaAction } from "./puzzle";
import { buildCinzaScene, type CinzaScene } from "./scene";
import { applyLight } from "../../render/light/apply";
import { buildMug, CINZA_LIGHT, nameStatic, paintedSurface, PLASTER_REPEAT, receivesBaked } from "./hd";
import { paintEnamel, paintGranilite, paintPlaster } from "./hd.textures";
import { systemReducedMotion } from "../../runtime/motion";

/**
 * Sala cinza (Fase 1A): 4 × 4 m, pé-direito 2,6 m, porta trancada ao norte, mesa com bilhete e caderno, guarda-
 * roupa, tapete e luz pendente com sombra. É a prova do motor e o molde que a 1B copia:
 * - `load` constrói tudo num `Group` privado (nunca toca `ctx.scene`), registra cada geometria e luz em `own`,
 *   cede o quadro entre as partes (a tela de carregamento respira) e para no primeiro abort;
 * - `enter` anexa o grupo, `dispose` solta (o runner drena o `own` depois);
 * - `update` só balança a luminária (com movimento reduzido, quase parada) e faz a lâmpada respirar, de forma
 *   determinística no tempo (a foto com o tempo preso sai igual).
 */

const yieldFrame = () => new Promise<void>((resolve) => setTimeout(resolve, 0));


/** Linhas da camada (conteúdo da sala, como os nós do protótipo). As do puzzle moram em `puzzle.ts` (rascunho). */
const LINES = {
  mesa: "Madeira gasta onde os braços apoiavam. Alguém escreveu aqui por muito tempo.",
  caderno: "Um caderno de capa preta, com elástico. Está fechado.",
} as const;

/**
 * O bilhete da mesa (T10): lido, não examinado (o exame fica para o caderno, que se vira na mão; o bilhete é texto).
 * RASCUNHO, a aprovar pelo dono (T12): diz onde está a chave (armário, prateleira de cima, no fundo), que é a porta DO
 * ARMÁRIO que emperra, e bate com as falas e com a 2ª pista.
 */
export const BILHETE: Doc = {
  id: "bilhete",
  title: "bilhete",
  text: "Se você acordou aqui, ainda dá tempo.\n\nA chave da porta está no armário,\nna prateleira de cima, lá no fundo.\nA porta do armário emperra: puxe com jeito.\n\nNão demore. A luz não aguenta a noite toda.",
  look: { tone: "#d6c9a6", seed: 421, folds: 2, ruled: true, signature: "· l." },
};

/** A chave no celular (Itens). Rascunho. */
const ITEMS = { [KEY_ITEM]: { name: "chave da porta", desc: "Ferro escuro, comprida, o dente gasto. Estava no fundo da prateleira de cima." } };

/**
 * Quanto a porta abre (rad, para FORA da sala, para o corredor) e em quanto tempo (s). Forçada, abre menos (torta).
 * Abrindo para fora, a folha nunca entra na sala: não precisa de colisão (a parede norte já fecha o vão) e não passa
 * pela mão nem pela lanterna de quem está no lugar da porta.
 */
const DOOR_SWING = 1.45;
const DOOR_SWING_FORCED = 1.2;
const DOOR_OPEN_SECONDS = 1.6;


export const cinzaLayer: Layer = {
  id: "cinza",
  manifest: {
    id: "cinza",
    textures: [],
    models: [],
    audio: [],
    // Tudo procedural: ~31 texturas de canvas (no máx. 256²) e ~25 mil triângulos (contados no e2e).
    budget: { triangles: 40_000, textureBytes: 31 * 256 * 256 * 4 * (4 / 3) },
  },
  async load(ctx, signal, own) {
    signal.throwIfAborted();
    const root = new ctx.three.Group();
    root.name = "camada-cinza";
    const maker = createMaker(ctx.three, ctx.kit, own);
    const step = async () => {
      await yieldFrame();
      signal.throwIfAborted();
    };
    await step();
    const hd = ctx.hd;
    let built: CinzaScene;
    let light: LayerInstance["light"];
    let dog: Awaited<ReturnType<typeof debugDog>> = null;
    if (hd) {
      const floorSet = paintGranilite(1024);
      await step();
      const wallSet = paintPlaster(1024);
      await step();
      built = await buildCinzaScene(maker, root, step, {
        floor: paintedSurface(hd.kit, "cinza:granilite", floorSet, 1024),
        wall: paintedSurface(hd.kit, "cinza:reboco", wallSet, 1024, PLASTER_REPEAT),
      });
      root.add(buildMug(maker, hd.kit, paintEnamel(512)));
      light = await lightUp(ctx.three, hd, root, own, signal);
      dog = await debugDog(ctx, hd, root, own);
    } else built = await buildCinzaScene(maker, root, step);
    signal.throwIfAborted();

    const speak = (api: Pick<ActApi, "say">, text: string) => api.say({ text, kind: "speech" });

    // porta norte: a folha gira na dobradiça para o corredor e mostra o escuro do outro lado
    const hinge = built.door.getObjectByName(DOOR_HINGE);
    const leak = built.door.getObjectByName(DOOR_LEAK);
    const beyond = built.door.getObjectByName("porta-alem");
    if (!hinge || !leak || !beyond) throw new Error("porta sem dobradiça");
    // o escuro de lá não é a porta: sai do objeto interativo (o ponto, a mira e o brilho são só da porta)
    built.door.updateMatrixWorld(true);
    root.attach(beyond);
    const colliders: Box2[] = [...WALL_COLLIDERS, ...FURNITURE_COLLIDERS];
    let swing: { from: number; to: number; t: number } | null = null;
    let doorShown = false;
    /** Abre a porta (na hora, ao entrar com ela aberta; ou animada, ao abrir agora). Idempotente. */
    const showDoorOpen = (forced: boolean, animate: boolean) => {
      if (doorShown) return;
      doorShown = true;
      const to = forced ? DOOR_SWING_FORCED : DOOR_SWING;
      beyond.visible = true;
      leak.visible = false;
      if (animate && !(ctx.reducedMotion?.() ?? systemReducedMotion())) swing = { from: hinge.rotation.y, to, t: 0 };
      else {
        hinge.rotation.y = to;
        hinge.updateMatrixWorld(true);
      }
    };

    /** Aplica uma ação ao puzzle: grava o estado (puzzles.cinza, a chave no inventário, a flag da porta) e executa os efeitos. */
    const dispatch = (api: Pick<ActApi, "save" | "say" | "sfx">, a: CinzaAction) => {
      const save = api.save.get();
      const prev = readCinza(save);
      const { state, effects } = cinzaPuzzle.reduce(prev, a);
      if (state !== prev) api.save.patch(cinzaPatch(save, state));
      for (const e of effects) {
        if (e.type === "say") speak(api, e.text);
        else if (e.type === "sfx") api.sfx(e.name);
        else if (e.type === "open" && e.target === DOOR_TARGET) showDoorOpen(state.forced, true);
      }
    };
    const objects: InteractiveObject[] = [
      { id: "mesa", place: "mesa", roots: [built.table], material: "madeira", verb: () => "examinar a mesa", enabled: () => true, act: (api) => speak(api, LINES.mesa) },
      {
        id: "bilhete",
        place: "mesa",
        roots: [built.note],
        material: "papel",
        verb: () => "ler o bilhete",
        enabled: () => true,
        act: (api) => {
          dispatch(api, { type: "read-note" });
          api.read(BILHETE);
        },
      },
      {
        id: "caderno",
        place: "mesa",
        roots: [built.notebook],
        material: "papel",
        verb: () => "abrir o caderno",
        enabled: () => true,
        act: (api) => api.examine({ root: built.notebook, distance: 0.38, title: "caderno", text: LINES.caderno }),
      },
      {
        id: "armario",
        place: "armario",
        roots: [built.wardrobe],
        material: "madeira",
        verb: (s) => {
          const c = readCinza(s);
          return !c.keyTaken && (c.noteRead || c.hints >= 2) ? "pegar a chave na prateleira" : "abrir o armário";
        },
        enabled: () => true,
        act: (api) => dispatch(api, { type: "take-key" }),
      },
      {
        // E usa a chave (ou bate, trancada); depois da 3ª pista e sem a chave, é de segurar: forçar (a saída).
        id: "porta",
        place: "porta",
        roots: [built.door],
        material: "madeira",
        verb: (s) => {
          const c = readCinza(s);
          return c.doorOpen ? "olhar o outro lado" : c.keyTaken ? "usar a chave na porta" : "abrir a porta";
        },
        enabled: () => true,
        hold: doorHold,
        // só chega aqui pelo segurar completo quando a porta é de segurar (o toque rápido dá a dica)
        act: (api) => dispatch(api, { type: doorHold(api.save.get()) ? "force-door" : "use-door" }),
      },
    ];

    // ajuste do jogo ou sistema, ao vivo (a sessão manda; sem ela, o sistema)
    const reduced = () => ctx.reducedMotion?.() ?? systemReducedMotion();
    const { lampPivot, lamp } = built;
    const baseIntensity = lamp.intensity;
    const puzzle: LayerPuzzle = {
      hints: cinzaPuzzle.hints,
      given: (s) => readCinza(s).hints,
      steps: (s) => cinzaSteps(readCinza(s)),
      solved: (s) => cinzaPuzzle.solved(readCinza(s)),
      forced: (s) => readCinza(s).forced,
      hint: () => dispatch({ save: ctx.save, say: ctx.say, sfx: (name) => ctx.audio.sfx(name) }, { type: "hint" }),
    };
    const instance: LayerInstance = {
      light,
      places: CINZA_GRAPH,
      // a sala de prova do motor liga as três mecânicas (controles R25)
      moves: { crouch: true, peek: true, flash: true },
      catalog: { docs: [BILHETE], items: ITEMS },
      colliders,
      puzzle,
      surfaces: [{ box: { minX: RUG.x0, maxX: RUG.x1, minZ: RUG.z0, maxZ: RUG.z1 }, surface: "tapete" }],
      objects,
      enter(save) {
        const c = readCinza(save);
        if (c.doorOpen || save.flags[DOOR_FLAG] === true) showDoorOpen(c.forced, false);
        ctx.scene.add(root);
        root.updateMatrixWorld(true);
      },
      update(dt, t) {
        if (swing) {
          swing.t = Math.min(1, swing.t + dt / DOOR_OPEN_SECONDS);
          // começa devagar (a folha pesada desgruda), solta no meio, assenta no fim
          const k = swing.t * swing.t * (3 - 2 * swing.t);
          hinge.rotation.y = swing.from + (swing.to - swing.from) * k;
          hinge.updateMatrixWorld(true);
          if (swing.t >= 1) swing = null;
        }
        dog?.update(dt, t);
        // Na alta fidelidade a luz da lâmpada está assada: ela não balança nem respira (limite conhecido do T0).
        if (hd) return;
        const amp = reduced() ? 0.2 : 1;
        lampPivot.rotation.z = Math.sin(t * 0.8) * 0.035 * amp;
        lampPivot.rotation.x = Math.sin(t * 0.55 + 1) * 0.025 * amp;
        // respiração da lâmpada (sem Math.random: a foto com o tempo preso é reproduzível)
        const dip = Math.sin(t * 2.3) * Math.sin(t * 7.1) > 0.92 ? 0.82 : 1;
        lamp.intensity = baseIntensity * dip * (1 + Math.sin(t * 13) * 0.012);
      },
      exit: () => ({}),
      dispose() {
        dog?.dispose();
        root.removeFromParent();
      },
    };
    return instance;
  },
};

/**
 * Prova do cachorro (T1, só debug: `&vigia=a|b|c`): o Vigia na sala cinza em alta fidelidade, diante da porta. Controle
 * pelo console em `window.__vigia` (`set({ pose, speed, turn, wag, bark, breathing, lookAt })`, `key(false)`), e pose
 * inicial por `&pose=`. Fora do debug não existe.
 */
async function debugDog(ctx: GameCtx, hd: NonNullable<GameCtx["hd"]>, root: THREE.Group, own: Own) {
  const search = typeof window === "undefined" ? "" : window.location.search;
  const q = new URLSearchParams(search);
  const which = q.get("vigia");
  if (!debugEnabled(search) || !which || !/^[abc]$/i.test(which)) return null;
  const { createDog } = await import("../antessala/pieces/vigia");
  const dog = createDog(ctx.three, hd.kit, own, which.toUpperCase() as "A" | "B" | "C");
  dog.root.position.set(Number(q.get("vx") ?? 0.1), 0, Number(q.get("vz") ?? 0.4));
  dog.root.rotation.y = Number(q.get("vr") ?? 0.5);
  const baseYaw = dog.root.rotation.y;
  root.add(dog.root);
  type Input = Parameters<typeof dog.update>[0];
  const poses = ["em-pe", "sentado", "deitado", "bebendo", "farejando"] as const;
  const pose = poses.find((p) => p === q.get("pose")) ?? "em-pe";
  let input: Input = { pose, speed: 0, turn: 0, lookAt: null, wag: 0.3, ears: 0, bark: false, breathing: 0.2 };
  const w = window as unknown as { __vigia?: unknown };
  w.__vigia = { set: (patch: Partial<Input>) => (input = { ...input, ...patch }), key: (v: boolean) => dog.setKey(v), get: () => input, triangles: dog.triangles };
  const at = new ctx.three.Vector3();
  return {
    update(dt: number, t: number) {
      const distance = ctx.camera.getWorldPosition(at).distanceTo(dog.root.position);
      dog.update(input, dt, t, distance);
      dog.root.rotation.y += baseYaw;
    },
    dispose() {
      dog.dispose();
      delete w.__vigia;
    },
  };
}

/** URL da luz assada da sala (`pnpm game:bake cinza`). */
export const CINZA_LIGHT_URL = "/game/cinza/sala.light.bin";

/**
 * Alta fidelidade: tudo o que é estático recebe luz assada (as peças soltas também, menos instâncias e esqueletos), cada
 * malha ganha a chave de luz estável, e o `.light.bin` é baixado e aplicado já no `load` (o `enter` é síncrono). Malha sem
 * pedaço válido fica com luz plana: lança em desenvolvimento (salvo ao assar) e avisa no console em produção.
 */
async function lightUp(
  three: typeof THREE,
  hd: NonNullable<GameCtx["hd"]>,
  root: THREE.Group,
  own: Own,
  signal: AbortSignal,
): Promise<NonNullable<LayerInstance["light"]>> {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || (mesh as THREE.InstancedMesh).isInstancedMesh || (mesh as THREE.SkinnedMesh).isSkinnedMesh) return;
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map((m) => hd.kit.baked(m)) : hd.kit.baked(mesh.material);
  });
  nameStatic(root, "cinza", (g) => own(g.clone()));
  const meshes = () => {
    const list: THREE.Mesh[] = [];
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh && !(mesh as THREE.InstancedMesh).isInstancedMesh && receivesBaked(mesh)) list.push(mesh);
    });
    return list;
  };
  const search = typeof window === "undefined" ? "" : window.location.search;
  const baking = process.env.NODE_ENV !== "production" && /[?&]assar=/.test(search);
  const file = await hd.loadLight(CINZA_LIGHT_URL, signal);
  // Prova do caminho de falha (`&luz=velha`, só com debug): finge que a geometria mudou depois do assado.
  const stale = debugEnabled(search) && /[?&]luz=velha/.test(search);
  if (stale && file?.chunks[0]) file.chunks[0] = { ...file.chunks[0], hash: (file.chunks[0].hash + 1) >>> 0 };
  const outcome = applyLight(three, meshes(), file, { checkHash: process.env.NODE_ENV !== "production" || stale });
  if (outcome.flat.length > 0 && !baking) {
    const msg = `[jogo] luz assada da sala cinza: ${outcome.flat.length} malha(s) com luz plana (${outcome.flat[0].name}: ${outcome.flat[0].reason}); rode \`pnpm game:bake cinza\``;
    if (process.env.NODE_ENV !== "production") throw new Error(msg);
    console.error(msg);
  }
  return { spec: CINZA_LIGHT, meshes };
}

/** Ponto do objeto (Ruling 4): centro XZ da caixa que envolve os `roots`. */
export function objectPoint(three: typeof THREE, roots: readonly THREE.Object3D[]): { x: number; z: number } {
  const box = new three.Box3();
  for (const root of roots) {
    root.updateWorldMatrix(true, true);
    box.expandByObject(root);
  }
  const c = box.getCenter(new three.Vector3());
  return { x: c.x, z: c.z };
}
