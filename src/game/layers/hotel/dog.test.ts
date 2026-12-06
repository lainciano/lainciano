import { describe, expect, it } from "vitest";
import { DOG_HOME, FACT_PLACE, createDogBrain, type DogSense } from "./dog";

const sense = (o: Partial<DogSense> = {}): DogSense => ({
  dt: 0.5,
  player: "centro",
  sitting: false,
  still: 0,
  dogAt: DOG_HOME,
  arrived: true,
  trust: 0,
  bowl: false,
  clock: false,
  rain: false,
  ...o,
});

/** Roda `seconds` com o mesmo sentido (o cachorro chega na hora quando `arrive`). */
function tick(brain: ReturnType<typeof createDogBrain>, seconds: number, s: Partial<DogSense>, arrive = true) {
  const events: string[] = [];
  let out = brain.step(sense(s));
  for (let t = 0.5; t < seconds; t += 0.5) {
    out = brain.step(sense({ ...s, dogAt: arrive ? out.target : (s.dogAt ?? DOG_HOME), arrived: arrive }));
    events.push(...out.events);
  }
  return { out, events };
}

describe("o Vigia: cérebro (máquina de estados pura)", () => {
  it("sem tigela cheia ele fica deitado nos degraus, olhando a pessoa", () => {
    const { out, events } = tick(createDogBrain(), 30, { player: "varanda" });
    expect(out).toMatchObject({ target: DOG_HOME, pose: "deitado", look: "player" });
    expect(events).toEqual([]);
  });

  it("com a tigela cheia e a pessoa longe dela, vai beber; bebido, volta à soleira", () => {
    const brain = createDogBrain();
    const near = tick(brain, 10, { bowl: true, player: "varanda" });
    expect(near.out.target).toBe(DOG_HOME);
    const { events } = tick(brain, 20, { bowl: true, player: "balcao" });
    expect(events).toContain("drank");
    // o redutor sobe a confiança para 1 com "drank": dali ele espera na soleira
    expect(tick(brain, 2, { bowl: true, trust: 1, player: "balcao" }).out.target).toBe("entrada");
  });

  it("depois de beber, quem senta ou fica quieta perto recebe a visita: 'near'", () => {
    const brain = createDogBrain();
    const { events, out } = tick(brain, 12, { trust: 1, player: "sofa", sitting: true });
    expect(events).toContain("near");
    expect(out.target).toBe("sofa");
  });

  it("emenda 1: sem relógio e chuva ele fica de olho no relógio; com os dois, confia", () => {
    const brain = createDogBrain();
    const watching = tick(brain, 10, { trust: 2, player: "balcao" });
    expect(watching.out).toMatchObject({ target: "relogio", look: "clock" });
    expect(watching.events).not.toContain("trust");
    const { events } = tick(brain, 15, { trust: 2, player: "balcao", clock: true, rain: true, still: 8 });
    expect(events).toContain("trust");
  });

  it("confiando, segue a pessoa e deita ao lado da cadeira da varanda quando ela senta", () => {
    const brain = createDogBrain();
    expect(tick(brain, 6, { trust: 3, player: "copa" }).out.target).toBe("copa");
    expect(tick(brain, 6, { trust: 3, player: "varanda-cadeira", sitting: true }).out).toMatchObject({ target: "varanda-cadeira", pose: "deitado" });
  });

  it("chamar: vai ao lugar do próximo fato não visto e olha para ele; sem confiança, só olha de onde está", () => {
    const brain = createDogBrain();
    const far = brain.call("relogio", 0);
    expect(far).toBe(false);
    expect(brain.step(sense({ trust: 0 })).look).toBe("fact");
    const b2 = createDogBrain();
    expect(b2.call("gaveta", 1)).toBe(true);
    expect(tick(b2, 3, { trust: 1 }).out).toMatchObject({ target: FACT_PLACE.gaveta, pose: "sentado", look: "fact" });
    // depois de um tempo ele desiste e volta ao que fazia
    expect(tick(b2, 30, { trust: 1 }).out.look).not.toBe("fact");
  });

  it("a tigela é dele: chamado para ela, vai até a varanda mesmo sem confiar (condução depois da chuva)", () => {
    const brain = createDogBrain();
    expect(brain.call("tigela", 0)).toBe(true);
    expect(tick(brain, 2, { trust: 0 }).out).toMatchObject({ target: FACT_PLACE.tigela, look: "fact" });
  });

  it("o latido é um pulso de um passo só", () => {
    const brain = createDogBrain();
    brain.bark();
    expect(brain.step(sense()).bark).toBe(true);
    expect(brain.step(sense()).bark).toBe(false);
  });
});
