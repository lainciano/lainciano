import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

describe("sigla fora do que se vê (resposta #4)", () => {
  it("nenhum texts.ts, *.textures.ts nem rótulo do registro do jogo contém a sigla TK", () => {
    const files = walk("src/game").filter((f) => /(^|\/)texts\.ts$|\.textures\.ts$|lab\/registry\.ts$/.test(f));
    expect(files.length).toBeGreaterThan(3);
    const hits = files.filter((f) => /\bTK\b/.test(readFileSync(f, "utf8")));
    expect(hits).toEqual([]);
  });
});
