import { describe, expect, it } from "vitest";
import { createQualityControl, downgrade, initialQuality, targetSize } from "./quality";

describe("qualidade", () => {
  it("desktop começa em 480, toque em 360", () => {
    expect(initialQuality(false, "auto")).toBe(480);
    expect(initialQuality(true, "auto")).toBe(360);
  });

  it("o ajuste manual vence o aparelho", () => {
    expect(initialQuality(true, "baixo")).toBe(240);
    expect(initialQuality(true, "alto")).toBe(480);
    expect(initialQuality(false, "medio")).toBe(360);
  });

  it("desce um degrau por vez e para no 240", () => {
    expect(downgrade(480)).toBe(360);
    expect(downgrade(360)).toBe(240);
    expect(downgrade(240)).toBe(240);
  });
});

describe("targetSize", () => {
  it("altura = linhas, largura = linhas × aspecto", () => {
    expect(targetSize(480, 16 / 9)).toEqual({ width: 853, height: 480 });
    expect(targetSize(360, 0.5)).toEqual({ width: 180, height: 360 });
  });

  it("nunca menor que 2 de largura; aspecto inválido (0, negativo, NaN) vira quadrado", () => {
    expect(targetSize(240, 0.001)).toEqual({ width: 2, height: 240 });
    expect(targetSize(240, 0)).toEqual({ width: 240, height: 240 });
    expect(targetSize(240, -1)).toEqual({ width: 240, height: 240 });
    expect(targetSize(240, Number.NaN)).toEqual({ width: 240, height: 240 });
  });
});

describe("createQualityControl", () => {
  it("no auto, cada disparo do FpsGuard desce um degrau até 240", () => {
    const q = createQualityControl(480, true);
    expect(q.canDegrade).toBe(true);
    expect(q.degrade()).toBe(true);
    expect(q.quality).toBe(360);
    expect(q.degrade()).toBe(true);
    expect(q.quality).toBe(240);
    expect(q.canDegrade).toBe(false);
    expect(q.degrade()).toBe(false);
    expect(q.quality).toBe(240);
  });

  it("setQuality manual desliga a descida automática (manual vence, sem volta a auto)", () => {
    const q = createQualityControl(480, true);
    q.choose(480);
    expect(q.auto).toBe(false);
    expect(q.canDegrade).toBe(false);
    expect(q.degrade()).toBe(false);
    expect(q.quality).toBe(480);
    q.choose(240);
    expect(q.quality).toBe(240);
    expect(q.auto).toBe(false);
  });

  it("ajuste manual desde o início: nunca desce", () => {
    const q = createQualityControl(360, false);
    expect(q.canDegrade).toBe(false);
    expect(q.degrade()).toBe(false);
    expect(q.quality).toBe(360);
  });

  it("resume (ajuste de volta em auto pelo celular): recomeça do degrau pedido e volta a descer", () => {
    const q = createQualityControl(480, true);
    q.choose(240);
    q.resume(480);
    expect(q.quality).toBe(480);
    expect(q.auto).toBe(true);
    expect(q.degrade()).toBe(true);
    expect(q.quality).toBe(360);
  });
});
