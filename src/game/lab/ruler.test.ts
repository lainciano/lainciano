import { describe, expect, it } from "vitest";
import { rulerTicks } from "./ruler";

describe("régua em cm", () => {
  it("um traço por cm até a extensão e um traço longo a cada 10 cm", () => {
    const t = rulerTicks(0.25);
    expect(t.filter((x) => x.cm % 10 === 0 && x.long).map((x) => x.cm)).toEqual([0, 10, 20]);
    expect(t.length).toBe(26);
    expect(t.every((x) => x.cm % 10 === 0 || !x.long)).toBe(true);
  });
});
