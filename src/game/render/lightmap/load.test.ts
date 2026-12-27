import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { writeLightmap } from "./format";
import { loadLightmap } from "./load";

const file = { room: "sala", width: 2, height: 2, density: 50, islands: [], planes: [{ name: "A", kind: "rgbm" as const, data: new Uint8Array(16).fill(7) }] };
const respond = (body: Uint8Array | null, status = 200) => (async () => new Response(body as BodyInit | null, { status })) as unknown as typeof fetch;

describe("loadLightmap", () => {
  it("descomprime e lê", async () => {
    const out = await loadLightmap("/x", new AbortController().signal, respond(gzipSync(writeLightmap(file))));
    expect(out?.room).toBe("sala");
    expect(out?.planes[0].data[3]).toBe(7);
  });
  it("404, lixo e arquivo sem gzip viram null (a casca fica com a luz por vértice)", async () => {
    const sig = new AbortController().signal;
    expect(await loadLightmap("/x", sig, respond(null, 404))).toBeNull();
    expect(await loadLightmap("/x", sig, respond(Uint8Array.of(1, 2, 3)))).toBeNull();
    expect(await loadLightmap("/x", sig, respond(writeLightmap(file)))).toBeNull();
    expect(await loadLightmap("/x", sig, respond(gzipSync(Uint8Array.of(9, 9, 9, 9, 9, 9, 9))))).toBeNull();
  });
  it("cancelado rejeita com AbortError", async () => {
    const c = new AbortController();
    c.abort();
    await expect(loadLightmap("/x", c.signal, respond(null))).rejects.toMatchObject({ name: "AbortError" });
  });
});
