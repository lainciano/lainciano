import { describe, expect, it } from "vitest";
import { predictDecode, predictEncode, readLightmap, writeLightmap, type LightmapFile } from "./format";

const island = (name: string, x: number, y: number, w: number, h: number) => ({ name, x, y, w, h, frame: { origin: [-2.25, 0, -2.5] as const, u: [4.5, 0, 0] as const, v: [0, 0, 5] as const, normal: [0, 1, 0] as const } });

function sample(width = 9, height = 7): LightmapFile {
  const planes = ["A", "B", "S"].map((name, p) => {
    const data = new Uint8Array(width * height * 4);
    for (let i = 0; i < data.length; i++) data[i] = (i * 37 + p * 11) & 0xff;
    return { name, kind: name === "S" ? ("sec" as const) : ("rgbm" as const), data };
  });
  return { room: "sala", width, height, density: 50, islands: [island("piso", 2, 2, 5, 3), island("teto", 1, 5, 4, 1)], planes };
}

describe("preditor (MED)", () => {
  it("ida e volta exata, em qualquer dado", () => {
    const w = 13;
    const h = 5;
    const src = new Uint8Array(w * h * 4);
    let x = 7;
    for (let i = 0; i < src.length; i++) src[i] = (x = (x * 1103515245 + 12345) >>> 0) >>> 24;
    const enc = predictEncode(src, w, h, 4);
    expect(enc).not.toEqual(src);
    expect(predictDecode(enc, w, h, 4)).toEqual(src);
  });

  it("um degradê vira um resíduo constante no miolo (é o que o gzip comprime)", () => {
    const w = 32;
    const h = 16;
    const src = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) src[y * w + x] = x + 2 * y;
    const enc = predictEncode(src, w, h, 1);
    const inner = new Set<number>();
    for (let y = 1; y < h; y++) for (let x = 1; x < w; x++) inner.add(enc[y * w + x]);
    expect(inner.size).toBe(1);
  });
});

describe("arquivo do lightmap", () => {
  it("ida e volta: cabeçalho, ilhas com a moldura e os planos", () => {
    const f = sample();
    const r = readLightmap(writeLightmap(f));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.file.room).toBe("sala");
    expect(r.file.width).toBe(9);
    expect(r.file.height).toBe(7);
    expect(r.file.density).toBe(50);
    expect(r.file.islands).toEqual(f.islands);
    expect(r.file.planes.map((p) => [p.name, p.kind])).toEqual([["A", "rgbm"], ["B", "rgbm"], ["S", "sec"]]);
    for (let p = 0; p < 3; p++) expect(r.file.planes[p].data).toEqual(f.planes[p].data);
  });

  it("recusa magia errada, versão nova, arquivo cortado e sobra no fim", () => {
    const bytes = writeLightmap(sample());
    const bad = bytes.slice();
    bad[0] ^= 0xff;
    expect(readLightmap(bad)).toEqual({ ok: false, reason: "magia" });
    const newer = bytes.slice();
    newer[4] = 99;
    expect(readLightmap(newer)).toEqual({ ok: false, reason: "versao" });
    expect(readLightmap(bytes.subarray(0, bytes.length - 3))).toEqual({ ok: false, reason: "corrompido" });
    expect(readLightmap(Uint8Array.of(...bytes, 0))).toEqual({ ok: false, reason: "corrompido" });
    expect(readLightmap(new Uint8Array(3))).toEqual({ ok: false, reason: "curto" });
  });

  it("plano com tamanho errado não se escreve", () => {
    const f = sample();
    f.planes[1] = { ...f.planes[1], data: new Uint8Array(5) };
    expect(() => writeLightmap(f)).toThrow(/plano/);
  });
});
