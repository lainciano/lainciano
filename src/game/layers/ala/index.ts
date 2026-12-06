import type * as THREE from "three";
import { lightUpRoom } from "../hdLight";
import type { InteractiveObject, Layer, LayerInstance } from "../types";
import type { SaveV1 } from "../../save/schema";
import { ALA_LIGHT, ALA_LIGHT_URL } from "./light";
import { ALA_COLLIDERS, ALA_GRAPH, ALA_SURFACES, WINDOW12_FLAG, alaBlockers } from "./plan";
import { buildAlaScene } from "./scene";
import { ALA_FALAS, ALA_VERBOS } from "./texts";

/**
 * Camada `ala`: a ala dos quartos do Episódio 2 (saguão, corredor, quartos 9–12, sacada, sala de leitura), só na alta
 * fidelidade. Chega-se pela porta norte da portaria (troca de camada, spec §8.2); a porta do saguão traz de volta.
 * Debug: `?jogo=1&debug=1&camada=ala`. O E1 monta a casca e as passagens; as peças, as deduções, a viagem e o 12 vêm
 * do E2 ao E6.
 */

const yieldFrame = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

export const alaLayer: Layer = {
  id: "ala",
  manifest: { id: "ala", textures: [], models: [], audio: [], budget: { triangles: 300_000, textureBytes: 256 * 1024 * 1024 } },
  async load(ctx, signal, own) {
    signal.throwIfAborted();
    if (!ctx.hd) throw new Error("ala: a camada só existe na alta fidelidade");
    const root: THREE.Group = new ctx.three.Group();
    root.name = "camada-ala";
    const step = async () => {
      await yieldFrame();
      signal.throwIfAborted();
    };
    const scene = await buildAlaScene(ctx.three, ctx.kit, own, root, step);
    scene.finish();
    const light = await lightUpRoom(ctx.three, ctx.hd, root, own, signal, { prefix: "ala", url: ALA_LIGHT_URL, spec: ALA_LIGHT });
    signal.throwIfAborted();

    // as paredes da planta + o que fecha o 12 pelo estado (a mesma lista viva que o controlador lê)
    const colliders = [...ALA_COLLIDERS];
    const syncBlockers = (s: SaveV1) => {
      colliders.length = ALA_COLLIDERS.length;
      colliders.push(...alaBlockers(s));
      scene.window12.visible = s.flags[WINDOW12_FLAG] !== true;
    };

    const objects: InteractiveObject[] = [
      {
        id: "porta-portaria",
        place: "saguao-entrada",
        roots: [scene.hits.portaria],
        material: "madeira",
        verb: () => ALA_VERBOS.voltar,
        enabled: () => true,
        act: () => ctx.switchLayer?.("hotel", "porta-norte"),
      },
      ...(["7", "8"] as const).map(
        (n): InteractiveObject => ({
          id: `porta-${n}`,
          place: `porta-${n}`,
          roots: [n === "7" ? scene.hits.door7 : scene.hits.door8],
          material: "madeira",
          verb: () => ALA_VERBOS.abrir,
          enabled: () => true,
          act: (api) => {
            api.sfx("fechadura");
            api.say({ text: ALA_FALAS.trancada, kind: "sound" });
          },
        }),
      ),
      {
        id: "porta-12",
        place: "porta-12",
        roots: [scene.hits.door12],
        material: "madeira",
        verb: () => ALA_VERBOS.abrir12,
        enabled: (s) => s.flags["porta12:aberta"] !== true,
        act: (api) => {
          api.sfx("corrente");
          api.say({ text: ALA_FALAS.corrente, kind: "sound" });
        },
      },
      {
        id: "janela-12",
        place: "sacada-12",
        roots: [scene.hits.window12],
        material: "vidro",
        verb: () => ALA_VERBOS.janela,
        enabled: (s) => s.flags[WINDOW12_FLAG] !== true,
        act: (api) => api.say({ text: ALA_FALAS.trinco, kind: "sound" }),
      },
    ];

    let lastFlags: SaveV1["flags"] | null = null;
    const instance: LayerInstance = {
      light,
      places: ALA_GRAPH,
      moves: { crouch: true, peek: true, flash: true },
      colliders,
      surfaces: ALA_SURFACES,
      objects,
      enter(save) {
        syncBlockers(save);
        lastFlags = save.flags;
        ctx.scene.add(root);
        root.updateMatrixWorld(true);
        ctx.audio.weather("chuva");
      },
      update(_dt, t) {
        const s = ctx.save.get();
        if (s.flags !== lastFlags) {
          lastFlags = s.flags;
          syncBlockers(s);
        }
        // a arandela perto do 12 pisca (zumbido): o peso do grupo A cai em rajadas curtas
        const flick = Math.sin(t * 3.1) * Math.sin(t * 11.7) > 0.86 ? 0.25 : 1;
        ctx.hd?.light.uGroupA.value.setScalar(flick * (1 + Math.sin(t * 17) * 0.02));
      },
      exit: () => ({}),
      dispose() {
        root.removeFromParent();
      },
    };
    return instance;
  },
};
