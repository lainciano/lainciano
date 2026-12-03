import { describe, expect, it, vi } from "vitest";
import { createStepSampleBank, pickTake, SAMPLE_GAIN_DB, SAMPLE_PITCH, STEP_SAMPLE_KEYS, STEP_SAMPLE_TAKES, stepSampleUrl, variation } from "./samples";

describe("sorteio e variação", () => {
  it("pickTake nunca repete a anterior e cobre todas as outras", () => {
    for (const count of [2, 3, 4]) {
      for (let prev = 0; prev < count; prev++) {
        const seen = new Set<number>();
        for (let i = 0; i < 40; i++) {
          const t = pickTake(count, prev, i / 40);
          expect(t).not.toBe(prev);
          expect(t).toBeGreaterThanOrEqual(0);
          expect(t).toBeLessThan(count);
          seen.add(t);
        }
        expect(seen.size).toBe(count - 1);
      }
    }
    expect(pickTake(1, 0, 0.9)).toBe(0);
    expect(pickTake(4, -1, 0.99)).toBe(3);
  });

  it("variação fica em ±3 % de altura e ±1,5 dB", () => {
    for (const [a, b] of [[0, 0], [0.999, 0.999], [0.5, 0.5], [0.2, 0.8]]) {
      const v = variation(a, b);
      expect(Math.abs(v.rate - 1)).toBeLessThanOrEqual(SAMPLE_PITCH + 1e-9);
      expect(Math.abs(20 * Math.log10(v.gain))).toBeLessThanOrEqual(SAMPLE_GAIN_DB + 1e-9);
    }
    expect(variation(0.5, 0.5)).toEqual({ rate: 1, gain: 1 });
  });

  it("URLs e chaves seguem o padrão público", () => {
    expect(stepSampleUrl("tapete", 2, "ogg")).toBe("/game/audio/steps/tapete-2.ogg");
    expect(STEP_SAMPLE_KEYS).toEqual(["step:granilite", "step:tapete", "step:madeira", "step:metal"]);
    expect(Object.values(STEP_SAMPLE_TAKES).every((n) => (n ?? 0) >= 3)).toBe(true);
  });
});

function fakeCtx(failDecode = false) {
  const sources: { buffer: unknown; start: ReturnType<typeof vi.fn>; playbackRate: { value: number }; onended: (() => void) | null }[] = [];
  const ctx = {
    decodeAudioData: vi.fn(async (b: ArrayBuffer) => {
      if (failDecode) throw new Error("decode");
      return { id: b.byteLength } as unknown as AudioBuffer;
    }),
    createBufferSource: () => {
      const s = { buffer: null as unknown, start: vi.fn(), playbackRate: { value: 1 }, onended: null as (() => void) | null, connect: (n: unknown) => n };
      sources.push(s);
      return s;
    },
    createGain: () => ({ gain: { value: 0 }, connect: (n: unknown) => n, disconnect() {} }),
  };
  return { ctx: ctx as unknown as AudioContext, sources, raw: ctx };
}

const out = {} as AudioNode;
const flush = () => new Promise((r) => setTimeout(r, 0));

describe("banca de passos", () => {
  it("antes de carregar devolve false (cai na receita) e dispara a carga uma vez só", async () => {
    const fetchBytes = vi.fn(async () => new ArrayBuffer(8));
    const bank = createStepSampleBank({ fetchBytes, canOgg: () => true, rand: () => 0.5 });
    const { ctx } = fakeCtx();
    expect(bank.overrides["step:granilite"](ctx, out, 0, 1)).toBe(false);
    expect(bank.overrides["step:granilite"](ctx, out, 0, 1)).toBe(false);
    await flush();
    const total = Object.values(STEP_SAMPLE_TAKES).reduce((a, b) => a + (b ?? 0), 0);
    expect(fetchBytes).toHaveBeenCalledTimes(total);
    expect(fetchBytes).toHaveBeenCalledWith("/game/audio/steps/metal-4.ogg");
  });

  it("carregada, toca uma tomada e nunca a mesma duas vezes seguidas", async () => {
    let n = 0;
    const bank = createStepSampleBank({ fetchBytes: async () => new ArrayBuffer(++n), canOgg: () => true, rand: () => 0.1 });
    const { ctx, sources } = fakeCtx();
    bank.warm(ctx);
    await flush();
    expect(bank.ready("tapete")).toBe(4);
    let prev: unknown = null;
    for (let i = 0; i < 30; i++) {
      expect(bank.overrides["step:tapete"](ctx, out, 0, 1)).toBeUndefined();
      const s = sources[sources.length - 1];
      expect(s.buffer).not.toBe(prev);
      prev = s.buffer;
      s.onended?.();
    }
  });

  it("sem suporte a ogg usa m4a", async () => {
    const fetchBytes = vi.fn(async () => new ArrayBuffer(8));
    const bank = createStepSampleBank({ fetchBytes, canOgg: () => false, rand: () => 0.5 });
    bank.warm(fakeCtx().ctx);
    await flush();
    expect(fetchBytes).toHaveBeenCalledWith("/game/audio/steps/madeira-1.m4a");
  });

  it("falha de fetch ou de decodificação deixa a superfície no procedural, sem erro", async () => {
    const bad = createStepSampleBank({ fetchBytes: async () => { throw new Error("404"); }, canOgg: () => true, rand: () => 0.5 });
    const { ctx } = fakeCtx();
    bad.warm(ctx);
    await flush();
    expect(bad.overrides["step:metal"](ctx, out, 0, 1)).toBe(false);
    const bad2 = createStepSampleBank({ fetchBytes: async () => new ArrayBuffer(4), canOgg: () => true, rand: () => 0.5 });
    const c2 = fakeCtx(true);
    bad2.warm(c2.ctx);
    await flush();
    expect(bad2.overrides["step:metal"](c2.ctx, out, 0, 1)).toBe(false);
  });

  it("rajada de passos respeita o teto de vozes de amostra", async () => {
    const bank = createStepSampleBank({ fetchBytes: async () => new ArrayBuffer(8), canOgg: () => true, rand: () => 0.3 });
    const { ctx, sources } = fakeCtx();
    bank.warm(ctx);
    await flush();
    for (let i = 0; i < 40; i++) bank.overrides["step:madeira"](ctx, out, 0, 1);
    expect(sources.length).toBe(4);
  });

  it("dispose descarta o que chegar depois", async () => {
    const bank = createStepSampleBank({ fetchBytes: async () => new ArrayBuffer(8), canOgg: () => true, rand: () => 0.5 });
    const { ctx } = fakeCtx();
    bank.warm(ctx);
    bank.dispose();
    await flush();
    expect(bank.ready("granilite")).toBe(0);
  });
});
