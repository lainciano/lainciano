import { describe, expect, it } from "vitest";
import { mergeSavePatch } from "../../save/merge";
import { initialSave, type SaveV1 } from "../../save/schema";
import { DOOR12_FLAG, WINDOW12_FLAG } from "./plan";
import { TRIP_DONE, TRIP_FLAG, canTravel, enterTrip, leaveTrip, onTrip } from "./trip";

const night2 = (extra: Partial<SaveV1> = {}): SaveV1 => ({ ...initialSave(0), night: 2, items: ["chave-mestra"], ...extra });

describe("a viagem pelo diário (E5, spec §6)", () => {
  it("só da noite 2 em diante, com o 12 ainda fechado e fora de outra viagem", () => {
    expect(canTravel(initialSave(0))).toBe(false);
    expect(canTravel(night2())).toBe(true);
    expect(canTravel(night2({ flags: { [WINDOW12_FLAG]: true } }))).toBe(false);
    expect(canTravel(night2({ flags: { [DOOR12_FLAG]: true } }))).toBe(false);
    expect(canTravel(mergeSavePatch(night2(), enterTrip(night2())))).toBe(false);
  });

  it("ir: a mão vai vazia, a pessoa chega à porta do 12 na noite 3; voltar devolve o que tinha, de pé diante do livro", () => {
    const there = mergeSavePatch(night2(), enterTrip(night2()));
    expect(onTrip(there)).toBe(true);
    expect(there).toMatchObject({ layer: "ala", place: "porta-12", items: [] });
    const back = mergeSavePatch(there, leaveTrip(there, false));
    expect(onTrip(back)).toBe(false);
    expect(back).toMatchObject({ layer: "hotel", place: "balcao", items: ["chave-mestra"] });
    expect(back.flags[WINDOW12_FLAG]).not.toBe(true);
    // a porta do 12 só ficou aberta lá: no agora a corrente segura de novo
    expect(there.flags[DOOR12_FLAG]).toBe(true);
    expect(back.flags[DOOR12_FLAG]).toBe(false);
  });

  it("a mudança feita persiste no agora (a janela do 12 entreaberta); viajar de novo sem mudar nada não acumula", () => {
    const there = mergeSavePatch(night2(), enterTrip(night2()));
    const changed = mergeSavePatch(there, leaveTrip(there, true));
    expect(changed.flags).toMatchObject({ [WINDOW12_FLAG]: true, [TRIP_DONE]: true, [TRIP_FLAG]: false });
    const twice = mergeSavePatch(mergeSavePatch(night2(), enterTrip(night2())), leaveTrip(there, false));
    const again = mergeSavePatch(mergeSavePatch(twice, enterTrip(twice)), leaveTrip(mergeSavePatch(twice, enterTrip(twice)), false));
    expect(again.items).toEqual(["chave-mestra"]);
    expect(again.flags).toEqual(twice.flags);
  });
});
