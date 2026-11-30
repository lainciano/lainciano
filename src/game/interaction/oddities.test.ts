import { describe, expect, it } from "vitest";
import { createOddities, inView, memoryView, type OddityCtx, type OdditySpec, type View } from "./oddities";

const at = (x: number, y: number, z: number) => ({ x, y, z });
/** Olhando para −z (norte) de (0, 1,6, 0). */
const north: View = { eye: at(0, 1.6, 0), fwd: at(0, 0, -1) };
const south: View = { eye: at(0, 1.6, 0), fwd: at(0, 0, 1) };

function fakeCtx(o: Partial<{ scares: boolean; visits: number; enabled: boolean }> = {}) {
  const flags: Record<string, boolean> = {};
  const ctx: OddityCtx = {
    flags: () => flags,
    mark: (f) => (flags[f] = true),
    scares: () => o.scares ?? true,
    visits: () => o.visits ?? 1,
    enabled: () => o.enabled ?? true,
  };
  return { ctx, flags };
}

/** Roda `seconds` em passos de 0,1 s com a mesma vista; devolve tudo o que disparou. */
function run(odd: ReturnType<typeof createOddities>, seconds: number, view: View): string[] {
  const out: string[] = [];
  for (let t = 0; t < seconds; t += 0.1) out.push(...odd.update(0.1, view));
  return out;
}

describe("estranhezas · inView", () => {
  const ahead = { at: at(0, 1.6, -3), cos: 0.9, reach: 5 };
  it("à frente e ao alcance: vê; de costas ou longe: não", () => {
    expect(inView(north, ahead)).toBe(true);
    expect(inView(south, ahead)).toBe(false);
    expect(inView(north, { ...ahead, reach: 2 })).toBe(false);
  });
  it("`flat` ignora a altura (olhar para o lado dela, não para o teto)", () => {
    const ceiling = { at: at(0, 2.6, -1), cos: 0.9, reach: 5 };
    expect(inView(north, ceiling)).toBe(false);
    expect(inView(north, { ...ceiling, flat: true })).toBe(true);
  });
});

describe("estranhezas · createOddities", () => {
  const lamp: OdditySpec = { id: "lampada", flag: "x:1", after: 300, look: { at: at(0, 2.5, -2), cos: 0.8, reach: 6, flat: true } };

  it("por tempo e olhar: só depois do tempo, só olhando, e uma vez só", () => {
    const { ctx, flags } = fakeCtx();
    const odd = createOddities([lamp], ctx);
    expect(run(odd, 299, north)).toEqual([]);
    expect(run(odd, 5, south)).toEqual([]); // de costas não dispara
    expect(run(odd, 1, north)).toEqual(["lampada"]);
    expect(flags["x:1"]).toBe(true);
    expect(run(odd, 600, north)).toEqual([]);
  });

  it("uma vez por SAVE: com a flag já gravada não dispara (recarregar não repete)", () => {
    const { ctx, flags } = fakeCtx();
    flags["x:1"] = true;
    expect(run(createOddities([lamp], ctx), 400, north)).toEqual([]);
  });

  it("estranheza sem `scare` dispara com `scares()` falso", () => {
    expect(run(createOddities([lamp], fakeCtx({ scares: false }).ctx), 400, north)).toEqual(["lampada"]);
  });

  it("`settings.scares` desligado e a chave global desligada calam tudo", () => {
    expect(run(createOddities([{ ...lamp, scare: true }], fakeCtx({ scares: false }).ctx), 400, north)).toEqual([]);
    expect(run(createOddities([lamp], fakeCtx({ enabled: false }).ctx), 400, north)).toEqual([]);
    // uma que não é susto (padrão) passa mesmo com os sustos desligados
    expect(run(createOddities([{ ...lamp, scare: false }], fakeCtx({ scares: false }).ctx), 400, north)).toEqual(["lampada"]);
  });

  it("por visita: só a partir da visita pedida", () => {
    const book: OdditySpec = { id: "livro", flag: "x:4", visits: 2 };
    expect(run(createOddities([book], fakeCtx({ visits: 1 }).ctx), 1, north)).toEqual([]);
    expect(run(createOddities([book], fakeCtx({ visits: 2 }).ctx), 1, north)).toEqual(["livro"]);
  });

  it("longe por um tempo, depois de ter visto: o tempo zera quando volta a olhar", () => {
    const cup = { at: at(0, 1, -2), cos: 0.9, reach: 4 };
    const mug: OdditySpec = { id: "cafe", flag: "x:2", seen: cup, away: cup, awayFor: 90 };
    const odd = createOddities([mug], fakeCtx().ctx);
    expect(run(odd, 200, south)).toEqual([]); // nunca viu: não conta
    expect(run(odd, 1, north)).toEqual([]);
    expect(run(odd, 60, south)).toEqual([]);
    expect(run(odd, 1, north)).toEqual([]); // voltou a olhar: zera
    expect(run(odd, 85, south)).toEqual([]);
    expect(run(odd, 6, south)).toEqual(["cafe"]);
  });

  it("`following`: só depois que a outra disparou, com o intervalo pedido", () => {
    const a: OdditySpec = { id: "a", flag: "x:a", after: 1 };
    const b: OdditySpec = { id: "b", flag: "x:b", following: { id: "a", seconds: 10 } };
    const odd = createOddities([a, b], fakeCtx().ctx);
    expect(run(odd, 0.85, north)).toEqual([]);
    expect(run(odd, 0.25, north)).toEqual(["a"]);
    expect(run(odd, 9, north)).toEqual([]);
    expect(run(odd, 2, north)).toEqual(["b"]);
  });

  it("`following` com a outra disparada num save anterior conta a partir da carga", () => {
    const { ctx, flags } = fakeCtx();
    flags["x:a"] = true;
    const b: OdditySpec = { id: "b", flag: "x:b", following: { id: "a", seconds: 10 } };
    const odd = createOddities([{ id: "a", flag: "x:a" }, b], ctx);
    expect(run(odd, 9, north)).toEqual([]);
    expect(run(odd, 2, north)).toEqual(["b"]);
  });

  it("`when` extra (lugar do jogador) e `away` instantâneo (não estar olhando agora)", () => {
    const path = { at: at(0, 0.2, -3), cos: 0.6, reach: 6, flat: true };
    let ok = false;
    const odd = createOddities([{ id: "som", flag: "x:s", away: path, when: () => ok }], fakeCtx().ctx);
    expect(run(odd, 1, south)).toEqual([]);
    ok = true;
    expect(run(odd, 1, north)).toEqual([]); // olhando: não
    expect(run(odd, 1, south)).toEqual(["som"]);
  });

  it("`force` (debug) dispara na hora, sem condição nenhuma, e grava a flag", () => {
    const { ctx, flags } = fakeCtx({ scares: false });
    const odd = createOddities([lamp], ctx);
    expect(odd.force("lampada")).toBe(true);
    expect(flags["x:1"]).toBe(true);
    expect(odd.force("nada")).toBe(false);
    expect(odd.fired()).toEqual(["lampada"]);
  });
});

describe("estranhezas · memoryView", () => {
  it("ctx.memory() não expõe horas", () => {
    const m = { visits: 3, arrivals: ["03:07"], examined: ["bilhete"] };
    expect(Object.keys(memoryView(m))).toEqual(["visits"]);
    expect(memoryView(m)).toEqual({ visits: 3 });
  });
});
