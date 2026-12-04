import { describe, expect, it } from "vitest";
import { motionReduced } from "./motion";

describe("movimento: sistema e ajuste do jogo (controles §5.4)", () => {
  it("'seguir o sistema' repete o sistema; 'completo' e 'reduzido' mandam", () => {
    expect([motionReduced("system", false), motionReduced("system", true)]).toEqual([false, true]);
    expect([motionReduced("full", false), motionReduced("full", true)]).toEqual([false, false]);
    expect([motionReduced("reduced", false), motionReduced("reduced", true)]).toEqual([true, true]);
  });
});
