import { describe, expect, it } from "vitest";
import { writeLight } from "./format";
import { loadLight } from "./load";

const good = writeLight({ room: "sala", variant: "base", main: { A: "a", B: null }, secondary: [], chunks: [] });
const respond = (body: Uint8Array | null, status = 200) =>
  (async () => new Response(body ? new Uint8Array(body) : null, { status })) as unknown as typeof fetch;

describe("loadLight", () => {
  it("arquivo válido", async () => {
    const f = await loadLight("/x.bin", new AbortController().signal, respond(good));
    expect(f?.room).toBe("sala");
  });
  it("rede caída, 404 e arquivo inválido viram null", async () => {
    const fail = (async () => {
      throw new TypeError("rede");
    }) as unknown as typeof fetch;
    expect(await loadLight("/x.bin", new AbortController().signal, fail)).toBeNull();
    expect(await loadLight("/x.bin", new AbortController().signal, respond(null, 404))).toBeNull();
    expect(await loadLight("/x.bin", new AbortController().signal, respond(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9])))).toBeNull();
  });
  it("sinal abortado rejeita com AbortError", async () => {
    const c = new AbortController();
    c.abort();
    await expect(loadLight("/x.bin", c.signal, respond(good))).rejects.toMatchObject({ name: "AbortError" });
  });
});
