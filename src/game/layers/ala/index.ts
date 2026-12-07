import type * as THREE from "three";
import { lightUpRoom } from "../hdLight";
import type { InteractiveObject, Layer, LayerInstance } from "../types";
import type { SaveV1 } from "../../save/schema";
import { ALA_LIGHT, ALA_LIGHT_URL } from "./light";
import { ALA_COLLIDERS, ALA_GRAPH, ALA_SURFACES, WINDOW12_FLAG, alaBlockers } from "./plan";
import { buildAlaScene } from "./scene";
import { ALA_FALAS, ALA_VERBOS, DOZE, FATOS, FOLHA_MAQUINA } from "./texts";
import { HOSPEDES_DONE, seeFact, type Fact } from "./deduce";
import { TRIP_SECONDS, leaveTrip, onTrip } from "./trip";
import { mergeSavePatch } from "../../save/merge";
import { readClose } from "../../interaction/readPage";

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
      // na noite 3 (a viagem) o 12 está aberto e sem corrente (spec §6)
      colliders.push(...alaBlockers(onTrip(s) ? mergeSavePatch(s, { flags: { "porta12:aberta": true } }) : s));
      scene.window12.visible = s.flags[WINDOW12_FLAG] !== true;
      scene.coat12.visible = onTrip(s);
      scene.door12.rotation.y = onTrip(s) || s.flags["porta12:aberta"] === true ? -1.35 : -0.09;
    };
    /** Fim da viagem: a tinta volta, de pé diante do livro, agora; `changed` = a janela destravada. */
    let tripLeft = -1;
    const endTrip = (changed: boolean) => {
      if (tripLeft < 0 || !onTrip(ctx.save.get())) return;
      tripLeft = -1;
      const patch = leaveTrip(ctx.save.get(), changed);
      const { layer, place, ...rest } = patch;
      ctx.save.patch(rest);
      ctx.switchLayer?.(layer ?? "hotel", place ?? "balcao");
    };

    /** Grava o fato visto (e o fecho da dedução quando for o último). */
    const see = (f: Fact) => {
      const s = ctx.save.get();
      const add = seeFact(s.flags, f);
      if (Object.keys(add).length) ctx.save.patch({ flags: { ...s.flags, ...add } });
    };
    const factObj = (id: string, place: string, root: THREE.Object3D, verb: string, f: Fact, line: (s: SaveV1) => string): InteractiveObject => ({
      id,
      place,
      roots: [root],
      material: "papel",
      verb: () => verb,
      enabled: () => true,
      act: (api) => {
        api.say({ text: line(api.save.get()), kind: "sound" });
        see(f);
      },
    });
    const faced = (s: SaveV1) => ((s.puzzles.hospede ?? {}) as { face?: boolean }).face === true;

    const objects: InteractiveObject[] = [
      factObj("maco-9", "cabeceira-9", scene.facts.maco9, `${ALA_VERBOS.olhar} o maço`, "maco9", () => FATOS.maco9),
      factObj("maco-10", "cabeceira-10", scene.facts.maco10, `${ALA_VERBOS.olhar} o maço`, "maco10", () => FATOS.maco10),
      factObj("maco-11", "cabeceira-11", scene.facts.maco11, `${ALA_VERBOS.olhar} o maço`, "maco11", () => FATOS.maco11),
      factObj("foto", "cabeceira-10", scene.facts.foto, `${ALA_VERBOS.olhar} a foto`, "foto", (s) => (faced(s) ? FATOS.fotoRosto : FATOS.fotoCostas)),
      {
        id: "maquina",
        place: "leitura-mesa",
        roots: [scene.facts.typewriter],
        material: "metal",
        verb: () => `${ALA_VERBOS.ler} a folha`,
        enabled: () => true,
        // leitura em close (06/12): a folha pintada em cima da máquina até a F3 modelar a folha no rolo
        act: (api) => readClose(api, ctx.three, ctx.camera, { id: "folha-maquina", root: scene.facts.typewriter, label: "folha na máquina", doc: () => ({ id: "folha-maquina", title: "folha na máquina", text: FOLHA_MAQUINA, look: { tone: "#e6e0d0", seed: 404, ruled: false } }) }),
      },
      {
        id: "porta-portaria",
        place: "saguao-entrada",
        roots: [scene.hits.portaria],
        material: "madeira",
        verb: () => ALA_VERBOS.voltar,
        // na noite 3 a ala fecha nas pontas
        enabled: (s) => !onTrip(s),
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
        enabled: (s) => s.flags["porta12:aberta"] !== true && !onTrip(s),
        act: (api) => {
          api.sfx("corrente");
          api.say({ text: ALA_FALAS.corrente, kind: "sound" });
          see("corrente");
        },
      },
      {
        id: "janela-12",
        place: "sacada-12",
        roots: [scene.hits.window12],
        material: "vidro",
        verb: () => ALA_VERBOS.janela,
        enabled: (s) => s.flags[WINDOW12_FLAG] !== true && !onTrip(s),
        act: (api) => {
          api.say({ text: ALA_FALAS.trinco, kind: "sound" });
          see("trinco");
        },
      },
    ];

    // na noite 3: a janela por dentro do 12 é o alvo do gesto (segurar para destravar o trinco)
    objects.push({
      id: "trinco-12",
      place: "quarto-12",
      roots: [scene.hits.window12],
      material: "metal",
      verb: () => ALA_VERBOS.destravar,
      enabled: (s) => onTrip(s),
      hold: { seconds: 1.2, verb: ALA_VERBOS.destravar },
      act: (api) => {
        api.sfx("trinco");
        api.say({ text: ALA_FALAS.destravou, kind: "sound" });
        endTrip(true);
      },
    });

    // o 12 (E6): o bilhete na letra dela, depois o relógio de cabeceira; 04:43 vira 04:44 e o apagão corta tudo
    const BILHETE_FLAG = "ep2:bilhete";
    const END_FLAG = "ep2:fim";
    let blackout = -1;
    objects.push(
      {
        id: "bilhete-12",
        place: "quarto-12",
        roots: [scene.facts.bilhete],
        material: "papel",
        verb: () => ALA_VERBOS.bilhete,
        enabled: (s) => !onTrip(s),
        act: (api) => {
          const s = api.save.get();
          if (s.flags[BILHETE_FLAG] !== true) api.save.patch({ flags: { ...s.flags, [BILHETE_FLAG]: true } });
          readClose(api, ctx.three, ctx.camera, { id: "bilhete-12", root: scene.facts.bilhete, label: "bilhete", doc: () => ({ id: "bilhete-12", title: "bilhete", text: DOZE.bilhete, look: { tone: "#ddd3bc", seed: 1212, ruled: false } }) });
        },
      },
      {
        id: "relogio-12",
        place: "cabeceira-12",
        roots: [scene.facts.clock12],
        material: "metal",
        verb: () => ALA_VERBOS.relogio,
        enabled: (s) => !onTrip(s) && s.flags[BILHETE_FLAG] === true && s.flags[END_FLAG] !== true && blackout < 0,
        act: (api) => {
          api.say({ text: DOZE.relogio, kind: "sound" });
          blackout = 0;
        },
      },
    );
    const endCard = () => ({
      id: "fim-episodio-2",
      title: DOZE.fimTitulo,
      text: [DOZE.fimLinha, "", DOZE.site].join("\n"),
      look: { tone: "#cfc9bd", seed: 6, ruled: false },
      actions: [{ label: DOZE.continuar, run: () => ctx.say({ text: DOZE.emBreve, kind: "system" }) }],
    });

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
        if (onTrip(save)) {
          // a lembrança: tinta sobre papel quente (modo 2 do pós), a chuva da noite 3 e o zumbido baixo
          tripLeft = TRIP_SECONDS;
          ctx.post.mode(2);
          ctx.say({ text: ALA_FALAS.zumbido, kind: "sound" });
          ctx.audio.moment("lembranca");
        }
        ctx.scene.add(root);
        root.updateMatrixWorld(true);
        ctx.audio.weather("chuva");
      },
      update(dt, t) {
        const s = ctx.save.get();
        if (blackout >= 0) {
          const before = blackout;
          blackout += dt;
          // 1,5 s olhando o relógio; o clique; 2 s de preto e silêncio; o cartão em gravura
          if (before < 1.5 && blackout >= 1.5) {
            ctx.audio.sfx("tique");
            ctx.say({ text: DOZE.clique, kind: "sound" });
            ctx.post.fade(0, 0.05);
            ctx.audio.moment("fim");
            ctx.audio.hush(true);
            ctx.hd?.light.uGroupS.value.setScalar(0);
            const s = ctx.save.get();
            ctx.save.patch({ flags: { ...s.flags, [END_FLAG]: true } });
          }
          if (before < 3.5 && blackout >= 3.5) {
            blackout = -1;
            ctx.audio.hush(false);
            ctx.post.fade(1, 1.5);
            ctx.read?.(endCard());
          }
        }
        if (tripLeft > 0) {
          tripLeft -= dt;
          if (tripLeft <= 0) {
            tripLeft = 0;
            endTrip(false);
          }
        }
        if (s.flags !== lastFlags) {
          // a dedução fechou agora (não ao entrar já fechada): a única confirmação é a luz que firma
          if (lastFlags && lastFlags[HOSPEDES_DONE] !== true && s.flags[HOSPEDES_DONE] === true) ctx.say({ text: FATOS.arandela, kind: "sound" });
          lastFlags = s.flags;
          syncBlockers(s);
        }
        // a arandela perto do 12 pisca (zumbido) até a dedução "todas as estadias são minhas"; depois, firme
        const steady = s.flags[HOSPEDES_DONE] === true;
        const flick = !steady && Math.sin(t * 3.1) * Math.sin(t * 11.7) > 0.86 ? 0.25 : 1;
        // depois do apagão (04:44) a ala fica no escuro: só a lanterna
        const dark = s.flags[END_FLAG] === true;
        ctx.hd?.light.uGroupA.value.setScalar(dark ? 0 : flick * (1 + Math.sin(t * 17) * 0.02));
        if (dark) ctx.hd?.light.uGroupS.value.setScalar(0);
      },
      exit: () => ({}),
      dispose() {
        root.removeFromParent();
      },
    };
    return instance;
  },
};
