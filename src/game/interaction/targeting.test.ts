import * as THREE from "three";
import { describe, expect, it } from "vitest";
import type { InteractiveObject } from "../layers/types";
import { initialSave } from "../save/schema";
import { REACH_3D, REACH_FLOOR } from "../world/reach";
import { announceTarget, coneHit, createAnnouncer, cycleOrder, nextInCycle, pickTarget, promptFor, touchHit } from "./targeting";

const save = initialSave(0);

function obj(id: string, over: Partial<InteractiveObject> = {}): InteractiveObject {
  return { id, place: "mesa", roots: [], material: "madeira", verb: () => `examinar ${id}`, enabled: () => true, act: () => {}, ...over };
}
const always = () => true;

describe("pickTarget", () => {
  it("sem acerto não há alvo", () => {
    expect(pickTarget(null, { x: 0, z: 0 })).toBeNull();
  });

  it("acerto a 1,5 m no chão: alvo existe mas fora do alcance", () => {
    const t = pickTarget({ id: "mesa", x: 1.5, z: 0, distance: 1.6 }, { x: 0, z: 0 });
    expect(t).toEqual({ id: "mesa", inReach: false });
  });

  it("acerto a 1,0 m no chão e 1,3 m em 3D: ao alcance", () => {
    expect(pickTarget({ id: "mesa", x: 0, z: -1, distance: 1.3 }, { x: 0, z: 0 })).toEqual({ id: "mesa", inReach: true });
  });

  it("limites exatos: 1,45 m no chão e 2,4 m em 3D ainda alcançam; um milímetro além, não", () => {
    const p = { x: 0, z: 0 };
    expect(pickTarget({ id: "a", x: REACH_FLOOR, z: 0, distance: 2 }, p)?.inReach).toBe(true);
    expect(pickTarget({ id: "a", x: REACH_FLOOR + 0.001, z: 0, distance: 2 }, p)?.inReach).toBe(false);
    expect(pickTarget({ id: "a", x: 1, z: 0, distance: REACH_3D }, p)?.inReach).toBe(true);
    expect(pickTarget({ id: "a", x: 1, z: 0, distance: REACH_3D + 0.001 }, p)?.inReach).toBe(false);
  });

  it("perto no chão mas longe em 3D (alto na parede) não alcança", () => {
    expect(pickTarget({ id: "a", x: 1, z: 0, distance: 2.6 }, { x: 0, z: 0 })?.inReach).toBe(false);
  });
});

describe("aviso (promptFor): só de perto", () => {
  const o = obj("mesa");

  it("fora do alcance o Prompt não recebe texto", () => {
    const far = pickTarget({ id: "mesa", x: 1.5, z: 0, distance: 1.6 }, { x: 0, z: 0 });
    expect(promptFor(far, o, save, 0, false)).toBeNull();
  });

  it("sem alvo ou sem objeto, nada", () => {
    expect(promptFor(null, o, save, 0, false)).toBeNull();
    expect(promptFor({ id: "mesa", inReach: true }, undefined, save, 0, false)).toBeNull();
  });

  it("ao alcance mostra o verbo do objeto no estado atual", () => {
    expect(promptFor({ id: "mesa", inReach: true }, o, save, 0, false)).toEqual({ text: "examinar mesa", key: "press", progress: null });
  });

  it("hold dependente do estado: sem hold no estado atual, o aviso é o do toque rápido", () => {
    const h = obj("porta", { hold: (st) => (st.flags.pista3 ? { seconds: 1.4, verb: "forçar a porta" } : undefined) });
    expect(promptFor({ id: "porta", inReach: true }, h, save, 0, false)).toEqual({ text: "examinar porta", key: "press", progress: null });
    expect(promptFor({ id: "porta", inReach: true }, h, { ...save, flags: { pista3: true } }, 0, false)).toEqual({ text: "forçar a porta", key: "hold", progress: 0 });
  });

  it("objeto de segurar: verbo do hold, tecla 'hold' e o anel com o progresso", () => {
    const h = obj("porta", { hold: { seconds: 1.4, verb: "forçar a porta" } });
    expect(promptFor({ id: "porta", inReach: true }, h, save, 0, false)).toEqual({ text: "forçar a porta", key: "hold", progress: 0 });
    expect(promptFor({ id: "porta", inReach: true }, h, save, 0.5, true)).toEqual({ text: "forçar a porta", key: "hold", progress: 0.5 });
  });
});

describe("cycleOrder", () => {
  const list = [
    obj("mesa"),
    obj("bilhete"),
    obj("caderno", { enabled: () => false }),
    obj("armario", { place: "armario" }),
    obj("lapis", { roots: [] }),
  ];

  it("só os do lugar atual, na ordem da camada", () => {
    expect(cycleOrder(list, "mesa", save, always)).toEqual(["mesa", "bilhete", "lapis"]);
    expect(cycleOrder(list, "armario", save, always)).toEqual(["armario"]);
  });

  it("exclui o objeto cujo enabled é falso", () => {
    expect(cycleOrder(list, "mesa", save, always)).not.toContain("caderno");
  });

  it("exclui o que não está visível", () => {
    expect(cycleOrder(list, "mesa", save, (o) => o.id !== "bilhete")).toEqual(["mesa", "lapis"]);
  });

  it("sem lugar (em viagem ou fora de qualquer parada) não há ciclo", () => {
    expect(cycleOrder(list, null, save, always)).toEqual([]);
  });

  it("exclui o objeto encoberto enquanto o que o cobre está lá (a carta sob o celular)", () => {
    const withPhone = [obj("celular"), obj("carta", { hiddenBy: "celular" }), obj("mesa")];
    expect(cycleOrder(withPhone, "mesa", save, always)).toEqual(["celular", "mesa"]);
  });

  it("o encoberto volta quando quem o cobre sai (desabilitado ou invisível)", () => {
    let phoneOn = true;
    const withPhone = [obj("celular", { enabled: () => phoneOn }), obj("carta", { hiddenBy: "celular" })];
    expect(cycleOrder(withPhone, "mesa", save, always)).toEqual(["celular"]);
    phoneOn = false;
    expect(cycleOrder(withPhone, "mesa", save, always)).toEqual(["carta"]);
    phoneOn = true;
    expect(cycleOrder(withPhone, "mesa", save, (o) => o.id !== "celular")).toEqual(["carta"]);
  });

  it("encoberto por um id que não existe na camada não some", () => {
    expect(cycleOrder([obj("carta", { hiddenBy: "fantasma" })], "mesa", save, always)).toEqual(["carta"]);
  });
});

describe("nextInCycle", () => {
  it("avança e dá a volta", () => {
    const order = ["a", "b", "c"];
    expect(nextInCycle(order, null)).toBe("a");
    expect(nextInCycle(order, "a")).toBe("b");
    expect(nextInCycle(order, "c")).toBe("a");
  });
  it("origem desconhecida começa pelo primeiro; lista vazia não tem próximo", () => {
    expect(nextInCycle(["a", "b"], "z")).toBe("a");
    expect(nextInCycle([], "a")).toBeNull();
  });
});

/** Palco de 800×600 px, câmera de 60° na origem olhando −z; o jogador está aos pés dela. */
const W = 800;
const H = 600;
const SLOP = { x: (22 * 2) / W, y: (22 * 2) / H };
/** Metros de um pixel a 1 m de distância. */
const PX = (2 * Math.tan((30 * Math.PI) / 180)) / H;

function stage() {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, W / H, 0.02, 60);
  scene.add(camera);
  const mat = new THREE.MeshPhongMaterial();
  const cube = (id: string, side: number, x: number, z: number) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(side, side, side), mat);
    mesh.position.set(x, 0, z);
    scene.add(mesh);
    scene.updateMatrixWorld(true);
    return obj(id, { roots: [mesh] });
  };
  const wall = () => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(3, 3, 0.05), new THREE.MeshPhongMaterial());
    mesh.position.set(0, 0, -0.5);
    scene.add(mesh);
    scene.updateMatrixWorld(true);
  };
  const raycaster = new THREE.Raycaster();
  const aim = { three: THREE, raycaster, camera, state: save, player: { x: 0, z: 0 }, occluders: { scene } };
  return { cube, wall, aim, scene };
}

describe("toque: raio de 22 px CSS em volta do dedo (R11)", () => {
  const finger = (dx: number, dy = 0) => new THREE.Vector2((dx * 2) / W, (dy * 2) / H);

  it("objeto de 20 px, dedo a 18 px do centro → acertado", () => {
    const s = stage();
    const o = s.cube("chave", 20 * PX, 0, -1);
    for (const f of [finger(-18), finger(18), finger(0, 18), finger(0, -18)]) {
      expect(touchHit({ ...s.aim, objects: [o] }, f, SLOP)?.id).toBe("chave");
    }
  });

  it("a 40 px o dedo já não alcança", () => {
    const s = stage();
    const o = s.cube("chave", 20 * PX, 0, -1);
    expect(touchHit({ ...s.aim, objects: [o] }, finger(40), SLOP)).toBeNull();
  });

  it("parede entre → não", () => {
    const s = stage();
    const o = s.cube("chave", 20 * PX, 0, -1);
    s.wall();
    expect(touchHit({ ...s.aim, objects: [o] }, finger(-18), SLOP)).toBeNull();
  });

  it("vence o mais perto do dedo; o acerto do centro, ao alcance, vence todos", () => {
    const s = stage();
    const near = s.cube("perto", 20 * PX, -24 * PX, -1);
    const far = s.cube("longe", 20 * PX, 30 * PX, -1);
    expect(touchHit({ ...s.aim, objects: [far, near] }, finger(0), SLOP)?.id).toBe("perto");
    const mid = s.cube("meio", 6 * PX, 0, -1);
    expect(touchHit({ ...s.aim, objects: [far, near, mid] }, finger(0), SLOP)?.id).toBe("meio");
  });

  it("acerto do centro fora do alcance cede ao vizinho ao alcance; sem vizinho, fica o do centro", () => {
    const s = stage();
    const back = s.cube("fundo", 1, 0, -4);
    expect(touchHit({ ...s.aim, objects: [back] }, finger(0), SLOP)?.id).toBe("fundo");
    const key = s.cube("chave", 20 * PX, 18 * PX, -1);
    expect(touchHit({ ...s.aim, objects: [back, key] }, finger(0), SLOP)?.id).toBe("chave");
  });
});

describe("mouse: cone de 0,6° para objetos menores que 8 cm (R12)", () => {
  /** Cubo cuja borda esquerda da face da frente fica a 0,5° do centro da tela. */
  const offAxis = (side: number) => {
    const s = stage();
    const o = s.cube("peca", side, Math.tan((0.5 * Math.PI) / 180) * (1 - side / 2) + side / 2, -1);
    return { s, o };
  };

  it("objeto de 5 cm a 0,5° fora do centro → acertado pelo cone", () => {
    const { s, o } = offAxis(0.05);
    expect(coneHit({ ...s.aim, objects: [o] })?.id).toBe("peca");
  });

  it("de 20 cm → não", () => {
    const { s, o } = offAxis(0.2);
    expect(coneHit({ ...s.aim, objects: [o] })).toBeNull();
  });

  it("nunca através de parede", () => {
    const { s, o } = offAxis(0.05);
    s.wall();
    expect(coneHit({ ...s.aim, objects: [o] })).toBeNull();
  });
});

describe("região viva: o texto e o ritmo (R22)", () => {
  it("monta 'alvo: <coisa> · <tecla> <ação>' a partir do verbo", () => {
    expect(announceTarget("ler a carta", "press", false)).toBe("alvo: carta · E ler");
    expect(announceTarget("olhar o quadro de cortiça", "press", false)).toBe("alvo: quadro de cortiça · E olhar");
    expect(announceTarget("sentar no sofá", "press", false)).toBe("alvo: sofá · E sentar");
    expect(announceTarget("dar corda", "hold", false)).toBe("alvo: dar corda · segure E");
    expect(announceTarget("ler a carta", "press", true)).toBe("alvo: carta · toque para ler");
  });

  it("dois anúncios em < 700 ms viram um (o alvo mais novo)", () => {
    const heard: string[] = [];
    const a = createAnnouncer((t) => heard.push(t));
    a.push("target", "alvo: a");
    a.update(0.016);
    expect(heard).toEqual(["alvo: a"]);
    a.update(0.2);
    a.push("target", "alvo: b");
    a.update(0.2);
    a.push("target", "alvo: c");
    a.update(0.2);
    expect(heard).toHaveLength(1);
    a.update(0.2);
    expect(heard).toEqual(["alvo: a", "alvo: c"]);
  });

  it("acontecimentos no mesmo intervalo saem juntos, sem se perder", () => {
    const heard: string[] = [];
    const a = createAnnouncer((t) => heard.push(t));
    a.push("event", "guardado: rádio");
    a.push("event", "aberto: rádio");
    a.update(0.016);
    expect(heard).toEqual(["guardado: rádio. aberto: rádio"]);
  });
});

describe("anúncio com a tecla do layout (V0.3.6a, R27)", () => {
  it("o nome da tecla vem de fora", () => {
    expect(announceTarget("ler a carta", "press", false, "enter")).toBe("alvo: carta · enter ler");
    expect(announceTarget("dar corda", "hold", false, "enter")).toBe("alvo: dar corda · segure enter");
  });
});
