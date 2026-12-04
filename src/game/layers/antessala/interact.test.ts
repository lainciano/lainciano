import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import { silentAudio } from "../../audio/types";
import { createGlow } from "../../interaction/glow";
import { holdFor } from "../../interaction/hold";
import { isCovered } from "../../interaction/targeting";
import { ITEM_NAMES } from "../../shell/strings";
import type { MaterialKit } from "../../render/materials";
import { initialSave } from "../../save/schema";
import type { SaveApi } from "../../save/store";
import { placesWithinReach } from "../../world/reach";
import type { ActApi, GameCtx, InteractiveObject, Own } from "../types";
import { antessalaLayer } from "./index";
import { createDoubleTap, createGaze } from "./interact";
import { PLAQUE_AT } from "./models/walls";
import { CLOCK_KEY } from "./puzzleClock";
import { OBJECT_ANCHORS } from "./places";
import { BIBLIA, cartaText, guestbookText, guestRowsFrom } from "./texts";

const BIBLE_IDS = ["celular", "carta", "livro-visitas", "maquina", "relogio", "gaveta", "casaco", "leitor", "quadro", "shape", "allstar", "radio", "muda", "vitrine", "caneca", "porta-porao", "sofa", "placa"];

function fakeKit(): MaterialKit {
  return {
    phong: (o: THREE.MeshPhongMaterialParameters) => new THREE.MeshPhongMaterial(o),
    basic: (o: THREE.MeshBasicMaterialParameters) => new THREE.MeshBasicMaterial(o),
    baked: (m: THREE.Material) => m,
    texture: () => new THREE.CanvasTexture(undefined as unknown as HTMLCanvasElement),
    dispose: () => {},
  } as unknown as MaterialKit;
}

async function load(initial: Partial<ReturnType<typeof initialSave>> = {}) {
  let state = { ...initialSave(0), ...initial };
  const save: SaveApi = {
    get: () => state,
    patch: (p) => (state = { ...state, ...p, flags: { ...state.flags, ...(p.flags ?? {}) } }),
    reset: () => {},
    wipeGame: () => {},
  };
  const post = { mode: vi.fn(), glitch: vi.fn(), fade: vi.fn(), reset: vi.fn() };
  const camera = new THREE.PerspectiveCamera();
  const ctx: GameCtx = {
    three: THREE,
    scene: new THREE.Scene(),
    camera,
    kit: fakeKit(),
    audio: silentAudio,
    say() {},
    save,
    post,
    site: { projects: [{ slug: "x", title: "Projeto X", year: 2024, kind: "web" }], email: "a@b.c", availability: "Disponível para contato." },
  };
  const own = (<T extends { dispose(): void }>(r: T): T => r) as Own;
  own.add = () => {};
  const instance = await antessalaLayer.load(ctx, new AbortController().signal, own);
  instance.enter(save.get());
  const said: string[] = [];
  const examined: string[] = [];
  const read: string[] = [];
  const api: ActApi = {
    save,
    say: (l) => said.push(l.text),
    sfx() {},
    examine: (o) => examined.push(o.title),
    read: (d) => read.push(d.id),
    sit: vi.fn(),
  };
  const get = (id: string): InteractiveObject => {
    const o = instance.objects.find((x) => x.id === id);
    if (!o) throw new Error(`sem objeto ${id}`);
    return o;
  };
  return { ctx, instance, save, post, camera, api, said, examined, read, get };
}

describe("antessala · objetos (B16)", () => {
  it("a caixa de cada objeto é igual antes e depois do brilho (a casca fica fora dos roots)", async () => {
    const { instance, ctx } = await load();
    const boxes = () =>
      instance.objects.map((o) => {
        const box = new THREE.Box3();
        for (const root of o.roots) box.expandByObject(root);
        return [o.id, ...box.min.toArray(), ...box.max.toArray()];
      });
    ctx.scene.updateMatrixWorld(true);
    const before = boxes();
    const glow = createGlow(instance.objects, () => false);
    for (const o of instance.objects) {
      glow.set(o.id);
      glow.update(0);
    }
    glow.dispose();
    expect(boxes()).toEqual(before);
  });

  it("todo item que a Antessala dá tem nome em minúsculas e com acento para o leitor de tela", async () => {
    const { instance, save, api, get } = await load({ puzzles: { [CLOCK_KEY]: { drawerOpen: true } } });
    for (const id of ["chave-corda", "celular", "carta", "casaco", "radio", "regador", "shape"]) get(id).act(api);
    instance.update(0.5, 0.5);
    const given = save.get().items;
    expect([...given].sort()).toEqual(["cartao", "chave-corda", "mapa", "radio", "regador"]);
    expect(given.map((id) => ITEM_NAMES[id]).sort()).toEqual(["cartão", "chave de corda", "mapa", "regador", "rádio"].sort());
  });

  it("todo objeto interativo da camada tem materialCount ≥ 1 no brilho", async () => {
    const { instance } = await load();
    const glow = createGlow(instance.objects, () => false);
    const dark = instance.objects.filter((o) => glow.materialCount(o.id) < 1).map((o) => o.id);
    expect(dark).toEqual([]);
    glow.dispose();
  });

  it("os 18 objetos da bíblia existem, com lugar, verbo e âncora a ≤ 1,45 m", async () => {
    const { instance, save } = await load();
    const anchors = OBJECT_ANCHORS.filter((a) => BIBLE_IDS.includes(a.id));
    expect(anchors).toHaveLength(18);
    const reach = placesWithinReach(
      instance.places,
      anchors.map((a) => ({ id: a.id, place: a.place, point: a.anchor })),
    );
    for (const id of BIBLE_IDS) {
      const o = instance.objects.find((x) => x.id === id);
      expect(o, id).toBeDefined();
      expect(o!.verb(save.get()).length, id).toBeGreaterThan(3);
      expect(o!.place, id).toBe(anchors.find((a) => a.id === id)!.place);
      expect(o!.roots.length, `${id} tem o que mirar`).toBeGreaterThan(0);
      expect(reach.find((r) => r.id === id)!.ok, `${id} a ${reach.find((r) => r.id === id)!.distance.toFixed(2)} m`).toBe(true);
    }
  });

  it("recarregar com o save: celular, rádio e regador já pegos somem da sala, e o leitor volta aceso", async () => {
    const { instance, get } = await load({ flags: { "antessala:celular": true }, items: ["radio", "regador", "cartao"] });
    expect(get("celular").roots[0].visible).toBe(false);
    expect(get("radio").roots[0].parent?.visible).toBe(false);
    expect(get("regador").roots[0].parent?.visible).toBe(false);
    expect(instance.objects.find((o) => o.id === "celular")!.enabled({ ...initialSave(0), flags: { "antessala:celular": true } })).toBe(false);
  });

  it("porta aberta sem cartão final visto (recarregou nos 3 s): o leitor devolve o cartão uma vez", async () => {
    const { get, api, read, save } = await load({ flags: { "antessala:porta-norte": true }, items: ["cartao"] });
    get("leitor").act(api);
    expect(read).toEqual(["fim-camada-01"]);
    expect(save.get().flags["antessala:fim"]).toBe(true);
    get("leitor").act(api);
    expect(read).toEqual(["fim-camada-01"]);
  });

  it("a carta fica fora do ciclo enquanto o celular está no balcão", async () => {
    const { instance, save, get } = await load();
    const s = save.get();
    const covered = isCovered(get("carta"), instance.objects, s, () => true);
    expect(covered).toBe(true);
    expect(get("carta").hiddenBy).toBe("celular");
  });

  it("pegar o celular: some da base, grava a flag e o SMS chega ao celular", async () => {
    const { instance, save, get, api, said } = await load();
    expect(instance.catalog?.messages?.(save.get())).toEqual([]);
    get("celular").act(api);
    expect(get("celular").enabled(save.get())).toBe(false);
    expect(get("celular").roots[0].visible).toBe(false);
    expect(instance.catalog?.messages?.(save.get())?.[0].text).toBe(BIBLIA.sms);
    expect(said).toEqual([BIBLIA.sms]);
  });

  it("textos literais da bíblia: chapéu, All Star e caneca", async () => {
    const { get, api, said, examined, save } = await load();
    get("chapeu").act(api);
    get("allstar").act(api);
    expect(said).toEqual([BIBLIA.chapeu, BIBLIA.allstar]);
    expect(BIBLIA.chapeu).toBe("Um chapéu preto. Alguém aqui dizia o próprio nome devagar.");
    expect(BIBLIA.allstar).toBe("O cadarço de um está desamarrado, como se alguém tivesse acabado de tirar.");
    expect(BIBLIA.caneca).toBe("Café. Frio.");
    get("caneca").act(api);
    expect(examined).toEqual(["caneca"]);
    expect(save.get().items).toEqual([]);
  });

  it("o casaco dá o cartão uma vez só", async () => {
    const { get, api, save, said } = await load();
    get("casaco").act(api);
    get("casaco").act(api);
    expect(save.get().items).toEqual(["cartao"]);
    expect(said).toHaveLength(2);
  });

  it("regar sem regador só fala (a etiqueta da bíblia); com o regador, rega uma vez", async () => {
    const { get, api, save, said } = await load();
    get("muda").act(api);
    expect(said[0]).toBe(BIBLIA.muda);
    expect(save.get().flags["antessala:regou"]).toBeUndefined();
    get("regador").act(api);
    expect(save.get().items).toContain("regador");
    get("muda").act(api);
    expect(save.get().flags["antessala:regou"]).toBe(true);
  });

  it("a máquina salva uma linha no Arquivo com a hora local", async () => {
    const { get, api, save, instance } = await load();
    get("maquina").act(api);
    expect(save.get().flags["lido:diario"]).toBe(true);
    const diario = instance.catalog!.docs!.find((d) => d.id === "diario")!;
    expect(diario.text).toMatch(/^Noite 1, \d\d:\d\d\. Cheguei\.$/);
  });

  it("a carta e o quadro usam os dados reais do site", async () => {
    const { get, api, read, examined } = await load();
    get("carta").act(api);
    expect(read).toEqual(["carta"]);
    expect(cartaText({ email: "a@b.c", availability: "Disponível para contato." })).toContain("a@b.c");
    expect(cartaText({ email: "a@b.c", availability: "Disponível para contato." })).toContain("Disponível para contato.");
    get("quadro").act(api);
    expect(read).toEqual(["carta", "quadro"]);
    expect(examined).toEqual([]);
  });

  it("kickflip só com 2 toques em menos de 0,4 s; um toque sozinho vira o shape (mapa)", async () => {
    const { get, api, instance, examined, save } = await load();
    const shape = get("shape");
    const deck = shape.roots[0];
    const x0 = deck.rotation.x;
    shape.act(api);
    instance.update(0.1, 1);
    shape.act(api);
    instance.update(0.3, 1.1);
    expect(deck.rotation.x).not.toBeCloseTo(x0, 3);
    expect(examined).toEqual([]);
    instance.update(1, 2);
    expect(deck.rotation.x).toBeCloseTo(x0, 5);
    // um toque só
    shape.act(api);
    instance.update(0.5, 3);
    expect(examined).toEqual(["shape"]);
    expect(save.get().items).toContain("mapa");
    // dois toques lentos (> 0,4 s): não é kickflip
    instance.update(1, 4);
    shape.act(api);
    instance.update(0.6, 5);
    shape.act(api);
    instance.update(0.1, 5.1);
    expect(deck.rotation.x).toBeCloseTo(x0, 5);
  });

  it("a placa vira gravura depois de 2 s parado diante dela e volta ao sair", async () => {
    const { ctx, instance, post, camera } = await load();
    camera.position.set(PLAQUE_AT.x, 1.6, PLAQUE_AT.z - 1.0);
    camera.lookAt(PLAQUE_AT.x, PLAQUE_AT.y, PLAQUE_AT.z);
    camera.updateMatrixWorld();
    for (let i = 0; i < 10; i++) instance.update(0.1, i * 0.1);
    expect(post.mode).not.toHaveBeenCalledWith(0);
    for (let i = 0; i < 15; i++) instance.update(0.1, 1 + i * 0.1);
    expect(post.mode).toHaveBeenLastCalledWith(0);
    camera.position.set(0, 1.6, 0);
    camera.lookAt(0, 1.6, -3);
    camera.updateMatrixWorld();
    instance.update(0.1, 3);
    expect(post.mode).toHaveBeenLastCalledWith(1);
    expect(ctx.post).toBe(post);
    instance.exit();
    expect(post.reset).toHaveBeenCalled();
  });
});

describe("antessala · mira", () => {
  it("do lugar do sofá, o raio ao rádio e ao All Star acerta o alvo certo (nenhuma caixa tapa)", async () => {
    const { instance, ctx } = await load();
    const from = new THREE.Vector3(-0.9, 1.6, 1.5);
    const ray = new THREE.Raycaster();
    const firstId = (to: THREE.Vector3) => {
      ray.set(from, to.clone().sub(from).normalize());
      let best: { d: number; id: string } | null = null;
      for (const o of instance.objects) {
        const h = ray.intersectObjects(o.roots, true)[0];
        if (h && (!best || h.distance < best.d)) best = { d: h.distance, id: o.id };
      }
      return best?.id;
    };
    ctx.scene.updateMatrixWorld(true);
    expect(firstId(new THREE.Vector3(-0.95, 0.5, 0.78))).toBe("radio");
    // do lugar da janela: o regador e a muda no peitoril
    from.set(-1.3, 1.6, -0.85);
    for (const id of ["regador", "muda"]) {
      const box = new THREE.Box3();
      for (const r of instance.objects.find((o) => o.id === id)!.roots) box.expandByObject(r);
      const c = box.getCenter(new THREE.Vector3());
      expect(firstId(c), `${id} ${JSON.stringify(c)} ${JSON.stringify(box.min)} ${JSON.stringify(box.max)}`).toBe(id);
    }
  });
});

describe("antessala · lógica pura", () => {
  it("toque duplo: janela de 0,4 s e o terceiro toque recomeça", () => {
    const t = createDoubleTap();
    expect(t.tap(0)).toBe("single");
    expect(t.tap(0.39)).toBe("double");
    expect(t.tap(0.5)).toBe("single");
    expect(t.tap(1.0)).toBe("single");
  });

  it("olhar parado: precisa de 2 s sem mexer e olhando; mexer zera", () => {
    const g = createGaze();
    expect(g.update(1, true, 0, 0)).toBe(false);
    expect(g.update(1.1, true, 0, 0)).toBe(true);
    expect(g.update(0.1, true, 0.1, 0)).toBe(false);
    expect(g.update(1, false, 0, 0)).toBe(false);
  });

  it("livro: sem ranking a página fica em branco; com ranking, nome e dia", () => {
    expect(guestRowsFrom(null)).toEqual([]);
    expect(guestbookText([])).toContain("em branco");
    const rows = guestRowsFrom([{ nickname: "Ana", createdAt: Date.UTC(2026, 10, 3) }]);
    expect(rows).toEqual([{ name: "Ana", time: "03/11" }]);
  });
});

describe("antessala · segurar e mecânicas (V0.3.6a, R23 e R25)", () => {
  it("nenhum segurar da Antessala passa de 1,4 s", async () => {
    const states = [
      { hints: 3 },
      { hints: 0, drawerOpen: true, keyTaken: true },
      { hints: 3, drawerOpen: true, keyTaken: true, wound: true },
    ];
    const seen = new Map<string, number>();
    for (const antessalaClock of states) {
      const { instance, save } = await load({ puzzles: { antessalaClock } });
      for (const o of instance.objects) {
        const spec = holdFor(o, save.get());
        if (!spec) continue;
        expect(spec.seconds, o.id).toBeLessThanOrEqual(1.4);
        seen.set(o.id, spec.seconds);
      }
    }
    // força 1,4 s; dar corda é segurar comum, 1,0 s
    expect(Object.fromEntries(seen)).toEqual({ gaveta: 1.4, relogio: 1 });
  });

  it("não liga agachar, espiar nem lanterna", async () => {
    const { instance } = await load();
    expect(instance.moves).toBeUndefined();
  });
});
