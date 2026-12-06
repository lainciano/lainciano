import { describe, expect, it } from "vitest";
import { HOSPEDES_DONE, hospedesDone, nextFact, seeFact } from "./deduce";

describe("as deduções do Episódio 2 (E4, spec §5)", () => {
  it("'todas as estadias são minhas' fecha só com o livro, as rondas e os três maços vistos", () => {
    let flags: Record<string, boolean> = {};
    for (const f of ["livro", "rondas", "maco9", "maco10"] as const) flags = { ...flags, ...seeFact(flags, f) };
    expect(hospedesDone(flags)).toBe(false);
    const last = seeFact(flags, "maco11");
    expect(last[HOSPEDES_DONE]).toBe(true);
    expect(hospedesDone({ ...flags, ...last })).toBe(true);
  });

  it("a foto e a corrente não são pré-requisito da primeira dedução; ver de novo não muda nada", () => {
    const flags = { ...seeFact({}, "foto") };
    expect(flags["ep2:foto"]).toBe(true);
    expect(seeFact(flags, "foto")).toEqual({});
  });

  it("chamar aponta o próximo fato não visto, na ordem do livro à janela", () => {
    expect(nextFact({})).toBe("livro");
    expect(nextFact({ "ep2:livro": true })).toBe("rondas");
    expect(nextFact({ "ep2:livro": true, "ep2:rondas": true, "ep2:maco9": true, "ep2:maco10": true, "ep2:maco11": true, "ep2:foto": true, "ep2:corrente": true })).toBe("trinco");
  });
});
