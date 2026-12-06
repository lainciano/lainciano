import { describe, expect, it } from "vitest";
import { formatHud } from "./hud";

const base = { fps: { p50: 16.7, p95: 33.4 }, frame: { calls: 65, triangles: 37377 }, quality: { level: "alto", scale: 0.85 }, place: "balcao", layer: "antessala" };

describe("formatHud", () => {
  it("mostra tempo de quadro, fps, calls, triângulos, qualidade e lugar", () => {
    const v = formatHud(base);
    const by = Object.fromEntries(v.rows.map((r) => [r.key, r.value]));
    expect(by.fps).toBe("p50 16,7 ms (60 fps) · p95 33,4 ms (30 fps)");
    expect(by.frame).toContain("65 calls");
    expect(by.frame.replace(/\D/g, "")).toBe("6537377");
    expect(by.quality).toBe("alto · 85%");
    expect(by.place).toBe("balcao");
  });

  it("o texto copiado leva as mesmas linhas da tela", () => {
    const v = formatHud(base);
    for (const r of v.rows) expect(v.text).toContain(`${r.label}: ${r.value}`);
    expect(v.text.split("\n")[0]).toBe("cripta · antessala");
  });

  it("sem amostra ainda: traços, nunca NaN nem Infinity", () => {
    const v = formatHud({ ...base, fps: { p50: 0, p95: NaN }, place: null });
    expect(v.text).not.toMatch(/NaN|Infinity/);
    expect(v.rows.find((r) => r.key === "place")?.value).toBe("–");
  });
});
