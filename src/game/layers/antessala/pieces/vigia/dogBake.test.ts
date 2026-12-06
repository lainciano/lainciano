import { writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { decodeDog, DOG_SCULPT_VERSION, encodeDog } from "./dogBake";
import { sculptDog } from "./sculptDog";

describe("Vigia assado", () => {
  it("codifica e decodifica sem perder a forma", () => {
    const mesh = {
      positions: new Float32Array([0, 0, 0, 0.1, 0, 0, 0, 0.1, 0]),
      normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
      colors: new Float32Array(9),
      fur: new Float32Array([0, 0, -1, 0.5, 0, -1, 0, 1, 0, 0, -1, 0]),
      skinIndex: new Uint16Array(12),
      skinWeight: new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]),
      indices: new Uint32Array([0, 2, 1]),
    };
    const d = {
      shell: mesh,
      eyes: [
        [0.04, 0.68, 0.53],
        [-0.04, 0.68, 0.53],
      ] as [[number, number, number], [number, number, number]],
      positions: new Float32Array([0, 0, 0, 0.1, 0, 0, 0, 0.1, 0]),
      normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
      colors: new Float32Array([0.02, 0.02, 0.02, 0.3, 0.2, 0.1, 0.5, 0.5, 0.5]),
      fur: new Float32Array([0, 0, -1, 0.5, 0, -1, 0, 1, 0, 0, -1, 0]),
      skinIndex: new Uint16Array([1, 2, 0, 0, 3, 3, 0, 0, 4, 5, 0, 0]),
      skinWeight: new Float32Array([0.7, 0.3, 0, 0, 1, 0, 0, 0, 0.5, 0.5, 0, 0]),
      indices: new Uint32Array([0, 1, 2]),
    };
    const back = decodeDog(encodeDog(d));
    expect([...back.positions]).toEqual([...d.positions]);
    expect(back.fur[2]).toBeCloseTo(-1, 2);
    expect(back.fur[3]).toBeCloseTo(0.5, 2);
    expect(back.skinWeight[1]).toBeCloseTo(0.3, 2);
    expect([...back.indices]).toEqual([0, 1, 2]);
    expect(back.eyes[1][0]).toBeCloseTo(-0.04, 6);
    expect([...back.shell.indices]).toEqual([0, 2, 1]);
  });

  // `pnpm game:dog`: esculpe e regrava `dogMesh.data.ts`
  it.skipIf(!process.env.CRIPTA_ASSAR_VIGIA)("assa o corpo", { timeout: 900_000 }, () => {
    const baked = encodeDog(sculptDog());
    expect(baked.version).toBe(DOG_SCULPT_VERSION);
    writeFileSync(
      new URL("./dogMesh.data.ts", import.meta.url),
      `import type { BakedDog } from "./dogBake";\n\n/** Gerado por \`pnpm game:dog\` (não editar à mão). */\nexport const BAKED_DOG: BakedDog | null = ${JSON.stringify(baked)};\n`,
    );
  });
});
