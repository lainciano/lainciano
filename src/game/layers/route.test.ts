import { describe, expect, it } from "vitest";
import { mergeSavePatch } from "../save/merge";
import { initialSave, type SaveV1 } from "../save/schema";
import { layerEntry, layerForPath } from "./route";

/** Aplica a entrada como a sessão faz (`fresh` = reset + patch). */
function enter(save: SaveV1, target: "cinza" | "hotel"): SaveV1 {
  const e = layerEntry(save, target);
  if (e.kind === "keep") return save;
  return mergeSavePatch(e.kind === "fresh" ? initialSave(save.startedAt) : save, e.patch);
}

describe("layerForPath (T4: o jogo é o hotel)", () => {
  it.each(["/", "/work/x", "/blog/post", "/contact", ""])("%j abre o hotel", (p) => {
    expect(layerForPath(p)).toBe("hotel");
    expect(layerForPath(p, "?jogo=1")).toBe("hotel");
  });

  it("a sala cinza só abre com ?debug=1&camada=cinza (debug ligado)", () => {
    expect(layerForPath("/", "?debug=1&camada=cinza", true)).toBe("cinza");
    expect(layerForPath("/", "?camada=cinza", false)).toBe("hotel");
    expect(layerForPath("/", "?debug=1&camada=porao", true)).toBe("hotel");
  });
});

describe("layerEntry (o save ao entrar na camada)", () => {
  it("save novo nasce no hotel, na varanda", () => {
    expect(initialSave(0)).toMatchObject({ layer: "hotel", place: "varanda" });
    expect(layerEntry(initialSave(0), "hotel")).toEqual({ kind: "keep" });
  });

  it("vindo de outra camada, o hotel nasce na varanda; voltar ao hotel mantém o lugar", () => {
    expect(layerEntry({ ...initialSave(0), layer: "cinza", place: "mesa" }, "hotel")).toEqual({ kind: "patch", patch: { layer: "hotel", place: "varanda" } });
    expect(layerEntry({ ...initialSave(0), place: "copa" }, "hotel")).toEqual({ kind: "keep" });
  });

  it("abrir a cinza de debug só troca a camada (o lugar salvo fica)", () => {
    const save: SaveV1 = { ...initialSave(0), place: "mesa" };
    expect(enter(save, "cinza")).toMatchObject({ layer: "cinza", place: "mesa" });
    expect(layerEntry({ ...save, layer: "cinza" }, "cinza")).toEqual({ kind: "keep" });
  });
});
