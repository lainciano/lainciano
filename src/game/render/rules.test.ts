import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** Regras do render novo (spec do transplante §10): determinismo e o que nunca entra no pacote. Lê os arquivos. */
const ROOT = join(__dirname, "..");
const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(f) ? [p] : [];
  });
const source = walk(ROOT).filter((f) => !/\.test\.tsx?$/.test(f));
const read = (f: string) => readFileSync(f, "utf8");
const rel = (f: string) => f.slice(ROOT.length + 1);

describe("determinismo", () => {
  it("sem Math.random no render e nas peças da alta fidelidade", () => {
    const files = source.filter((f) => rel(f).startsWith("render/") || /layers\/cinza\/hd(\.textures)?\.ts$/.test(rel(f)));
    expect(files.length).toBeGreaterThan(10);
    expect(files.filter((f) => read(f).includes("Math.random")).map(rel)).toEqual([]);
  });
});

describe("o assador nunca entra no pacote", () => {
  it("render/bake só é importado de dentro dele e da sessão, atrás do NODE_ENV", () => {
    const importers = source.filter((f) => !rel(f).startsWith("render/bake/") && /["'][^"']*render\/bake\//.test(read(f)));
    expect(importers.map(rel)).toEqual(["runtime/session.ts"]);
    const text = read(join(ROOT, "runtime/session.ts"));
    const at = text.indexOf("render/bake/");
    const guard = text.lastIndexOf('process.env.NODE_ENV !== "production"', at);
    expect(guard).toBeGreaterThan(0);
    expect(text.slice(guard, at).split("\n").length).toBeLessThanOrEqual(8);
  });
  it("three-mesh-bvh só dentro de render/bake", () => {
    expect(source.filter((f) => read(f).includes("three-mesh-bvh") && !rel(f).startsWith("render/bake/")).map(rel)).toEqual([]);
  });
});

describe("JS inicial", () => {
  it("o hospedeiro do jogo não puxa render, runtime nem camadas", () => {
    for (const f of ["GameHost.tsx", "activation.ts", "labels.ts"]) {
      const imports = read(join(ROOT, f)).match(/from\s+["'][^"']+["']/g) ?? [];
      expect(imports.filter((i) => /\/(render|runtime|layers)\//.test(i) || /["']\.\/(render|runtime|layers)/.test(i)), f).toEqual([]);
    }
  });
});
