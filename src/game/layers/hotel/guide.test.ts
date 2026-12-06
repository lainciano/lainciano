import { describe, expect, it } from "vitest";
import { EP1_INITIAL, nightStart, reduceEp1, type Ep1Action, type Ep1State } from "./episode";
import { CALLED_FACT, guideBeat } from "./guide";

const run = (actions: Ep1Action[], from: Ep1State = EP1_INITIAL) => actions.reduce((s, a) => reduceEp1(s, a).state, from);
const SET_0444: Ep1Action[] = [1, 2, 3].flatMap((i) => Array.from({ length: 4 }, () => ({ type: "wheel" as const, index: i, dir: 1 as const })));

describe("condução por sinais", () => {
  it("o 1º ponto é o próprio Vigia: chamar fica ensinado na varanda", () => {
    expect(guideBeat(EP1_INITIAL)).toMatchObject({ id: "vigia", object: "cachorro" });
  });

  it("segue a ordem das deduções até a chave 12", () => {
    const ids: string[] = [];
    let s = run([{ type: "look", fact: CALLED_FACT }]);
    const step = (a: Ep1Action[]) => {
      ids.push(guideBeat(s)!.id);
      s = run(a, s);
    };
    step([{ type: "look", fact: "reserva" }]);
    step([{ type: "look", fact: "gancho12" }]);
    step([{ type: "open-hatch" }]);
    step([{ type: "look", fact: "rondas" }]);
    step([...SET_0444, { type: "open-drawer" }]);
    step([{ type: "take-clock-key" }]);
    step([{ type: "open-hatch" }, { type: "take-key12" }]);
    expect(ids).toEqual(["reserva", "gancho12", "relogio", "rondas", "cadeado", "gaveta", "relogio-chave"]);
    // depois da chave: o relógio anda e o ponto espera a chuva
    expect(guideBeat(s)).toBeNull();
  });

  it("depois da chuva: a água, a tigela, a confiança, a mestra e a porta norte", () => {
    let s = run([{ type: "look", fact: CALLED_FACT }, ...SET_0444, { type: "open-drawer" }, { type: "take-clock-key" }, { type: "open-hatch" }, { type: "take-key12" }, { type: "rain" }]);
    expect(guideBeat(s)?.id).toBe("agua");
    s = run([{ type: "fill-mug" }], s);
    expect(guideBeat(s)?.id).toBe("tigela");
    s = run([{ type: "pour-bowl" }], s);
    expect(guideBeat(s)?.id).toBe("confianca");
    s = run([{ type: "dog", event: "drank" }, { type: "dog", event: "near" }, { type: "dog", event: "trust" }], s);
    expect(guideBeat(s)).toMatchObject({ id: "mestra", object: "cachorro" });
    s = run([{ type: "take-master" }], s);
    expect(guideBeat(s)).toMatchObject({ id: "porta", object: "porta-norte" });
    s = run([{ type: "try-north" }], s);
    expect(guideBeat(s)).toBeNull();
  });

  it("noite 2: a gaveta já está aberta e o Vigia confia; o ponto pula o que não se faz mais", () => {
    const s = run([{ type: "look", fact: CALLED_FACT }, { type: "look", fact: "reserva" }, { type: "look", fact: "gancho12" }, { type: "look", fact: "relogio" }], nightStart(2));
    expect(guideBeat(s)?.id).toBe("relogio-chave");
  });
});
