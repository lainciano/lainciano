import { describe, expect, it } from "vitest";
import { mulberry } from "../paint";
import { GLSL_DECODE, RGBM_RANGE, decodeOct, decodeRgbm, encodeOct, encodeRgbm } from "./codec";

const buf = new Uint8Array(8);

describe("RGBM", () => {
  it("ida e volta com erro relativo ≤ 2% entre 0,01 e 8", () => {
    for (const v of [0.01, 0.2, 1, 3.7, 8]) {
      encodeRgbm(v, v / 2, v / 4, buf, 0);
      const [r, g, b] = decodeRgbm(buf, 0);
      expect(Math.abs(r - v) / v).toBeLessThanOrEqual(0.02);
      expect(g).toBeCloseTo(v / 2, 1);
      expect(b).toBeCloseTo(v / 4, 1);
    }
  });

  it("satura acima do alcance e zera NaN e negativo", () => {
    encodeRgbm(50, NaN, -1, buf, 0);
    expect(decodeRgbm(buf, 0)).toEqual([expect.closeTo(8, 1), 0, 0]);
  });

  it("escreve no deslocamento pedido sem tocar o resto", () => {
    buf.fill(7);
    encodeRgbm(1, 1, 1, buf, 4);
    expect(Array.from(buf.subarray(0, 4))).toEqual([7, 7, 7, 7]);
    expect(decodeRgbm(buf, 4)[0]).toBeCloseTo(1, 1);
  });
});

describe("octaedro", () => {
  it("erro angular ≤ 1,5° em 2000 direções da semente 7", () => {
    const r = mulberry(7);
    let worst = 0;
    for (let i = 0; i < 2000; i++) {
      const z = r() * 2 - 1;
      const a = r() * Math.PI * 2;
      const s = Math.sqrt(1 - z * z);
      const v = [s * Math.cos(a), s * Math.sin(a), z];
      encodeOct(v[0] * 3, v[1] * 3, v[2] * 3, buf, 0);
      const d = decodeOct(buf, 0);
      expect(Math.hypot(...d)).toBeCloseTo(1, 5);
      const dot = Math.min(1, v[0] * d[0] + v[1] * d[1] + v[2] * d[2]);
      worst = Math.max(worst, (Math.acos(dot) * 180) / Math.PI);
    }
    expect(worst).toBeLessThanOrEqual(1.5);
  });

  it("vetor nulo decodifica +y", () => {
    encodeOct(0, 0, 0, buf, 0);
    const d = decodeOct(buf, 0);
    expect(d[0]).toBeCloseTo(0, 2);
    expect(d[1]).toBeCloseTo(1, 2);
    expect(d[2]).toBeCloseTo(0, 2);
  });
});

it("o GLSL usa o mesmo alcance e declara as duas funções", () => {
  expect(GLSL_DECODE).toContain(`${RGBM_RANGE}.0`);
  expect(GLSL_DECODE).toContain("vec3 decodeRgbm(");
  expect(GLSL_DECODE).toContain("vec3 decodeOct(");
});

describe("secundário (1 byte, curva de raiz)", () => {
  it("ida e volta: erro ≤ 3% de 0,07 a 4 e ≤ 0,002 absoluto abaixo", async () => {
    const { encodeSec, decodeSec, SEC_RANGE } = await import("./codec");
    expect(SEC_RANGE).toBe(4);
    for (let x = 0.0; x <= 4.0001; x += 0.01) {
      const y = decodeSec(encodeSec(x));
      if (x >= 0.07) expect(Math.abs(y - x) / x).toBeLessThanOrEqual(0.03);
      else expect(Math.abs(y - x)).toBeLessThanOrEqual(0.002);
    }
    expect(decodeSec(encodeSec(99))).toBeCloseTo(4, 6);
    expect(encodeSec(NaN)).toBe(0);
    expect(encodeSec(-2)).toBe(0);
  });
  it("o GLSL decodifica o secundário com o mesmo alcance", async () => {
    const { GLSL_DECODE: g } = await import("./codec");
    expect(g).toContain("decodeSec(");
    expect(g).toContain("4.0");
  });
});
