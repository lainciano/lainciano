import { describe, expect, it } from "vitest";
import { combineOverrides, createOwnerSampleBank, KEY_TURN_AT, OWNER_SETS } from "./ownerSamples";

/** Contexto mínimo: decodifica tudo para um buffer falso e registra cada `start` com a taxa e o ganho. */
function fakeCtx() {
  const started: { at: number; buffer: unknown; gain: number }[] = [];
  const ctx = {
    decodeAudioData: async (b: ArrayBuffer) => ({ name: new TextDecoder().decode(b) }),
    createBufferSource() {
      const src = {
        buffer: null as unknown,
        playbackRate: { value: 1 },
        onended: null as null | (() => void),
        connect: (n: unknown) => n,
        start: (at: number) => started.push({ at, buffer: src.buffer, gain: g.gain.value }),
      };
      return src;
    },
    createGain() {
      g = { gain: { value: 1 }, connect: (n: unknown) => n, disconnect() {} };
      return g;
    },
  };
  let g = { gain: { value: 1 }, connect: (n: unknown) => n, disconnect() {} };
  return { ctx: ctx as unknown as AudioContext, started };
}

const env = (fail = false) => ({
  fetchBytes: async (url: string) => {
    if (fail) throw new Error("404");
    return new TextEncoder().encode(url).buffer as ArrayBuffer;
  },
  canOgg: () => true,
  rand: () => 0.5,
});
const flush = () => new Promise((r) => setTimeout(r, 0));

describe("gravações do dono (teclado e chave)", () => {
  it("todas as teclas usam o teclado gravado; enter/voltar pegam a tomada forte", async () => {
    const bank = createOwnerSampleBank(env());
    const { ctx, started } = fakeCtx();
    bank.warm(ctx);
    await flush();
    await flush();
    expect(bank.ready("tecla")).toBe(OWNER_SETS.tecla.takes.length);
    expect(bank.overrides["phone-key:key:3"](ctx, {} as AudioNode, 0, 1)).toBeUndefined();
    expect(String((started[0].buffer as { name: string }).name)).toContain("/teclado/tecla-");
    expect(String((started[0].buffer as { name: string }).name)).not.toContain("forte");
    bank.overrides["phone-key:key:enter"](ctx, {} as AudioNode, 0, 1);
    expect(String((started[1].buffer as { name: string }).name)).toContain("tecla-forte");
  });

  it("a mestra: a chave entra e gira depois; sem amostra cai na receita (false)", async () => {
    const bank = createOwnerSampleBank(env());
    const { ctx, started } = fakeCtx();
    bank.warm(ctx);
    await flush();
    await flush();
    bank.overrides["sfx:chave-porta"](ctx, {} as AudioNode, 10, 1);
    expect(started.map((s) => s.at)).toEqual([10, 10 + KEY_TURN_AT]);
    const empty = createOwnerSampleBank(env(true));
    const other = fakeCtx();
    empty.warm(other.ctx);
    await flush();
    expect(empty.overrides["sfx:chave-nao-gira"](other.ctx, {} as AudioNode, 0, 1)).toBe(false);
    expect(empty.overrides["phone-key:key:1"](other.ctx, {} as AudioNode, 0, 1)).toBe(false);
  });

  it("porta trancada, tilintar e gaveta tocam as gravações; sem amostra, a receita", async () => {
    const bank = createOwnerSampleBank(env());
    const { ctx, started } = fakeCtx();
    bank.warm(ctx);
    await flush();
    await flush();
    for (const k of ["sfx:knock", "sfx:key", "sfx:gaveta"]) expect(bank.overrides[k](ctx, {} as AudioNode, 0, 1)).toBeUndefined();
    const names = started.map((s) => String((s.buffer as { name: string }).name));
    expect(names[0]).toContain("/porta/knock-");
    expect(names[1]).toContain("/chaveiro/tilintar-1");
    expect(names[2]).toContain("/gaveta/abre-");
    const empty = createOwnerSampleBank(env(true));
    const other = fakeCtx();
    empty.warm(other.ctx);
    await flush();
    expect(empty.overrides["sfx:gaveta"](other.ctx, {} as AudioNode, 0, 1)).toBe(false);
  });

  it("combineOverrides: o primeiro banco com a chave vence; chave ausente = undefined", () => {
    const a = { "step:granilite": () => undefined };
    const bank = createOwnerSampleBank(env());
    const all = combineOverrides(a, bank.overrides);
    expect(all["step:granilite"]).toBe(a["step:granilite"]);
    expect(all["phone-key:key:1"]).toBeTypeOf("function");
    expect(all["sfx:nada"]).toBeUndefined();
  });
});
