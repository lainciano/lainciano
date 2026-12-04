import { describe, expect, it } from "vitest";
import { cameraFov, FOV_STEPS_H, horizontalFov, horizontalSetting, ROTATE_FLAG, shouldInviteRotate, verticalFromHorizontal } from "./fov";

// Controles §5.1 (±0,5°). As colunas largas da tabela têm erro de conta nas linhas 80/90: valem as contas da R5.
const near = (v: number, expected: number) => expect(Math.abs(v - expected), `${v} ≠ ${expected}`).toBeLessThanOrEqual(0.5);

describe("fov Hor+ (R5)", () => {
  it("degraus horizontais 80·90·95·100·105 viram os verticais guardados", () => {
    expect(FOV_STEPS_H).toEqual([80, 90, 95, 100, 105]);
    [50.5, 58.7, 63, 67.6, 72.5].forEach((v, i) => near(verticalFromHorizontal(FOV_STEPS_H[i]), v));
  });

  it("16:9 com ajuste 95: vertical 63,0 e horizontal 95", () => {
    const v = cameraFov(verticalFromHorizontal(95), 1.778);
    near(v, 63);
    near(horizontalFov(v, 1.778), 95);
  });

  it("paisagem larga: teto horizontal efetivo de 105° (21:9 com 90)", () => {
    near(horizontalFov(cameraFov(verticalFromHorizontal(90), 2.37), 2.37), 105);
  });

  it("19,5:9 com ajuste 80: abaixo do teto, horizontal 91,3", () => {
    const v = cameraFov(verticalFromHorizontal(80), 2.17);
    near(v, 50.5);
    near(horizontalFov(v, 2.17), 91.3);
  });

  it("em pé (0,46): vertical 78 fixo, horizontal ~41, seja qual for o ajuste", () => {
    for (const h of FOV_STEPS_H) {
      const v = cameraFov(verticalFromHorizontal(h), 0.46);
      expect(v).toBe(78);
      near(horizontalFov(v, 0.46), 41);
    }
  });

  it("aspecto inválido devolve o ajuste", () => {
    expect(cameraFov(63.1, 0)).toBe(63.1);
    expect(cameraFov(63.1, Number.NaN)).toBe(63.1);
  });

  it("o número mostrado é o horizontal de 16:9, nunca acima do teto (saves antigos em vertical)", () => {
    for (const h of FOV_STEPS_H) expect(horizontalSetting(verticalFromHorizontal(h))).toBe(h);
    expect(horizontalSetting(62)).toBe(94);
    expect(horizontalSetting(80)).toBe(105);
  });

  it("convite a girar: só no toque, em pé e uma vez", () => {
    expect(shouldInviteRotate(0.46, true, {})).toBe(true);
    expect(shouldInviteRotate(2.17, true, {})).toBe(false);
    expect(shouldInviteRotate(0.46, false, {})).toBe(false);
    expect(shouldInviteRotate(0.46, true, { [ROTATE_FLAG]: true })).toBe(false);
  });
});
