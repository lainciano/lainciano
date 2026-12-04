import { describe, expect, it } from "vitest";
import { keyLabels, loadLayoutMap, withKey } from "./keyLabels";

const AZERTY = new Map([["KeyQ", "a"], ["KeyW", "z"], ["KeyA", "q"], ["KeyS", "s"], ["KeyD", "d"], ["KeyE", "e"], ["KeyL", "l"], ["KeyR", "r"], ["KeyI", "i"]]);

describe("rótulos de tecla pelo layout (V0.3.6a, R27)", () => {
  it("layout AZERTY: rótulo do ciclo = A", async () => {
    const layout = await loadLayoutMap({ keyboard: { getLayoutMap: async () => AZERTY } });
    const k = keyLabels("wasd", layout);
    expect(k.cycle).toBe("A");
    expect(k.interact).toBe("E");
    expect(k.move).toBe("zqsd");
  });

  it("sem getLayoutMap (ou recusado), vale a letra QWERTY", async () => {
    for (const nav of [{}, { keyboard: {} }, { keyboard: { getLayoutMap: () => Promise.reject(new Error("não")) } }]) {
      expect(await loadLayoutMap(nav)).toBeNull();
    }
    expect(keyLabels("wasd", null)).toEqual({ interact: "E", cycle: "Q", places: "L", read: "R", back: ["E", "⌫"], move: "wasd" });
  });

  it("predefinição \"setas, uma mão\": enter age, [ lugares, ⌫ volta", () => {
    const k = keyLabels("arrows", null);
    expect(k).toMatchObject({ interact: "enter", places: "[", back: ["⌫"], move: null });
  });

  it("tecla morta ou vazia no layout cai na letra QWERTY", () => {
    expect(keyLabels("wasd", new Map([["KeyQ", "Dead"], ["KeyE", ""]]))).toMatchObject({ cycle: "Q", interact: "E" });
  });

  it("withKey troca só a letra solta do rótulo", () => {
    expect(withKey("segure E", "E", "enter")).toBe("segure enter");
    expect(withKey("nada ao alcance daqui. L abre os lugares.", "L", "[")).toBe("nada ao alcance daqui. [ abre os lugares.");
    expect(withKey("segure E para {verb}.", "E", "E")).toBe("segure E para {verb}.");
  });
});
