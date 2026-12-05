import { describe, expect, it } from "vitest";
import { BYTES_PER_VERTEX, LIGHT_MAGIC, geometryHash, readLight, writeLight, type LightFile } from "./format";

const chunk = (name: string, n: number, fill: number) => ({ name, vertexCount: n, hash: 0xdeadbeef + n, data: new Uint8Array(n * BYTES_PER_VERTEX).fill(fill) });
const file = (): LightFile => ({
  room: "sala",
  variant: "base",
  main: { A: "lâmpada", B: null },
  secondary: ["fluorescente", null, "monitor"],
  chunks: [chunk("cinza:lote:açúcar", 3, 9), chunk("cinza:lote:piso", 5, 200)],
});

describe("ida e volta", () => {
  it("devolve o mesmo arquivo", () => {
    const r = readLight(writeLight(file()));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.file).toEqual(file());
  });
});

describe("arquivos ruins", () => {
  it("curto", () => expect(readLight(new Uint8Array(7))).toEqual({ ok: false, reason: "curto" }));
  it("magia errada", () => {
    const b = writeLight(file());
    new DataView(b.buffer).setUint32(0, LIGHT_MAGIC ^ 1, true);
    expect(readLight(b)).toEqual({ ok: false, reason: "magia" });
  });
  it("versão futura", () => {
    const b = writeLight(file());
    new DataView(b.buffer).setUint16(4, 2, true);
    expect(readLight(b)).toEqual({ ok: false, reason: "versao" });
  });
  it("último pedaço truncado", () => {
    const b = writeLight(file());
    expect(readLight(b.subarray(0, b.length - 1))).toEqual({ ok: false, reason: "corrompido" });
  });
  it("lixo depois do fim", () => {
    const b = writeLight(file());
    const c = new Uint8Array(b.length + 3);
    c.set(b);
    expect(readLight(c)).toEqual({ ok: false, reason: "corrompido" });
  });
});

describe("geometryHash", () => {
  const pos = [0.1, 0.2, 0.3, 1, 1, 1];
  const nor = [0, 1, 0, 1, 0, 0];
  const h = geometryHash(pos, nor);
  it("muda ao mover um vértice 1 mm", () => expect(geometryHash([0.101, 0.2, 0.3, 1, 1, 1], nor)).not.toBe(h));
  it("não muda ao mover 0,2 mm", () => expect(geometryHash([0.1002, 0.2, 0.3, 1, 1, 1], nor)).toBe(h));
  it("muda ao trocar a ordem de dois vértices", () => expect(geometryHash([1, 1, 1, 0.1, 0.2, 0.3], [1, 0, 0, 0, 1, 0])).not.toBe(h));
  it("muda com a normal", () => expect(geometryHash(pos, [0, 0, 1, 1, 0, 0])).not.toBe(h));
});
