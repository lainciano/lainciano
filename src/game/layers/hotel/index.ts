import type * as THREE from "three";
import { createMaker } from "../../render/kit";
import { ANTESSALA_LIGHT } from "../antessala/hd";
import { lightUpRoom } from "../hdLight";
import type { Layer, LayerInstance } from "../types";
import { HOTEL_COLLIDERS, HOTEL_PLACES, HOTEL_SURFACES } from "./places";
import { visibleDigits } from "../antessala/models/padlock";
import type { Ep1Action } from "./episode";
import { createHotelPlay, docs } from "./play";
import { buildHotelScene } from "./scene";

/**
 * Camada `hotel`: o térreo do Episódio 1 (portaria, copa, varanda), só na alta fidelidade. T3 monta as peças; o jogo do
 * episódio entra no T5: o redutor em `episode.ts`, os objetos e o estado visual em `play.ts`. Abre por debug com
 * `?jogo=1&debug=1&camada=hotel` (o motor sobe em alta fidelidade sozinho para esta camada).
 */

export const HOTEL_LIGHT_URL = "/game/hotel/sala.light.bin";
const yieldFrame = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

export const hotelLayer: Layer = {
  id: "hotel",
  manifest: { id: "hotel", textures: [], models: [], audio: [], budget: { triangles: 300_000, textureBytes: 256 * 1024 * 1024 } },
  async load(ctx, signal, own) {
    signal.throwIfAborted();
    if (!ctx.hd) throw new Error("hotel: a camada só existe na alta fidelidade");
    const root: THREE.Group = new ctx.three.Group();
    root.name = "camada-hotel";
    const maker = createMaker(ctx.three, ctx.kit, own, "hotel");
    const step = async () => {
      await yieldFrame();
      signal.throwIfAborted();
    };
    const scene = await buildHotelScene(maker, root, step);
    scene.finish();
    const light = await lightUpRoom(ctx.three, ctx.hd, root, own, signal, { prefix: "hotel", url: HOTEL_LIGHT_URL, spec: ANTESSALA_LIGHT });
    // o fogareiro da copa só acende com o café (T5)
    ctx.hd.light.uGroupS.value.z = 0;
    signal.throwIfAborted();
    const play = createHotelPlay(ctx, scene);
    const instance: LayerInstance = {
      light,
      places: HOTEL_PLACES,
      moves: { crouch: true, peek: true, flash: true },
      colliders: HOTEL_COLLIDERS,
      surfaces: HOTEL_SURFACES,
      objects: play.objects,
      debug: {
        lockDigits: () => visibleDigits(ctx.three, scene.padlock.wheels, ctx.camera),
        game: () => ({ ...play.state(), visual: play.debug() }),
        gameAct: (a) => play.dispatch(a as Ep1Action),
      },
      catalog: { docs: [docs.cartao, docs.rondas, docs.mestra, docs.bilhete] },
      enter(save) {
        play.enter(save);
        ctx.scene.add(root);
        root.updateMatrixWorld(true);
      },
      update(dt, t) {
        play.update(dt, t);
        // a lâmpada âmbar respira pelo peso do grupo A (a luz dela está assada)
        const dip = Math.sin(t * 2.3) * Math.sin(t * 7.1) > 0.92 ? 0.84 : 1;
        ctx.hd?.light.uGroupA.value.setScalar(dip * (1 + Math.sin(t * 13) * 0.012));
        scene.mist.offset.x = (t * 0.006) % 1;
      },
      exit: () => ({}),
      dispose() {
        root.removeFromParent();
      },
    };
    return instance;
  },
};
