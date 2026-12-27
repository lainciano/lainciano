import * as THREE from "three";
import { mkdirSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { MaterialKit } from "../render/materials";
import { decodeHand, encodeHand } from "./handBake";
import { bakeMode } from "./handRig";
import { createHands } from "./hands";

const kit = (): MaterialKit => ({
  phong: (o) => new THREE.MeshPhongMaterial(o),
  basic: (o) => new THREE.MeshBasicMaterial(o),
  baked: (m: THREE.Material) => m,
  texture: () => new THREE.CanvasTexture(undefined as unknown as HTMLCanvasElement),
  dispose: () => {},
});

describe("mão assada", () => {
  it("codifica e decodifica sem perder a forma", () => {
    const h = {
      positions: new Float32Array([0, 0, 0, 0.01, 0, 0, 0, 0.01, 0]),
      normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
      colors: new Float32Array([0.5, 0.3, 0.2, 0.5, 0.3, 0.2, 0.5, 0.3, 0.2]),
      skin: new Float32Array([1, 0.5, 0, 1, 0, 1]),
      skinIndex: new Uint16Array([3, 4, 0, 0, 3, 3, 0, 0, 5, 3, 0, 0]),
      skinWeight: new Float32Array([0.6, 0.4, 0, 0, 1, 0, 0, 0, 0.5, 0.5, 0, 0]),
      nail: new Float32Array([-9, -9, 0.5, -0.25, 1, 0]),
      indices: new Uint32Array([0, 1, 2]),
      classes: new Map([[1, { start: 0, count: 3 }]]),
    };
    const back = decodeHand(encodeHand("k", h));
    expect([...back.positions]).toEqual([...h.positions]);
    expect(back.normals[2]).toBeCloseTo(1, 2);
    expect(back.colors[0]).toBeCloseTo(0.5, 2);
    expect(back.skinIndex[1]).toBe(4);
    expect(back.skinWeight[1]).toBeCloseTo(0.4, 2);
    expect([...back.indices]).toEqual([0, 1, 2]);
    expect(back.nail[0]).toBe(-9);
    expect(back.nail[2]).toBeCloseTo(0.5, 2);
    expect(back.nail[3]).toBeCloseTo(-0.25, 2);
    expect(back.classes.get(1)).toEqual({ start: 0, count: 3 });
  });

  // `pnpm game:hands`: esculpe ao vivo e regrava `handMesh.data.ts`
  it.skipIf(!process.env.CRIPTA_ASSAR_MAOS)("assa as mãos", { timeout: 600_000 }, () => {
    bakeMode.live = true;
    createHands(THREE, kit(), new THREE.PerspectiveCamera(), new THREE.Scene(), { seed: 1, reduced: false, still: false, flashOn: true }).dispose();
    bakeMode.live = false;
    const names = Object.keys(bakeMode.out);
    expect(names.length).toBeGreaterThan(0);
    const body = names.map((n) => `  ${JSON.stringify(n)}: ${JSON.stringify(bakeMode.out[n])},`).join("\n");
    writeFileSync(
      new URL("./handMesh.data.ts", import.meta.url),
      `import type { BakedHand } from "./handBake";\n\n/** Gerado por \`pnpm game:hands\` (não editar à mão). */\nexport const BAKED_HANDS: Record<string, BakedHand> = {\n${body}\n};\n`,
    );
  });

  // `CRIPTA_EXPORTAR_MAOS=<pasta>`: malha, pesos e ossos da pose de ligação para o Blender (scripts/blender)
  const target = process.env.CRIPTA_EXPORTAR_MAOS;
  it.skipIf(!target)("exporta as mãos para o Blender", { timeout: 600_000 }, () => {
    bakeMode.live = true;
    createHands(THREE, kit(), new THREE.PerspectiveCamera(), new THREE.Scene(), { seed: 1, reduced: false, still: false, flashOn: true }).dispose();
    bakeMode.live = false;
    mkdirSync(target as string, { recursive: true });
    for (const [name, baked] of Object.entries(bakeMode.out)) {
      const h = decodeHand(baked);
      const { parent, ...spec } = bakeMode.specs[name];
      const segs = [...spec.digits.flatMap((d) => d.segs), ...spec.limbs];
      const parents = Object.fromEntries([...new Set(segs.map((s) => s.bone))].map((b) => [b, parent(b)]));
      const list = (a: ArrayLike<number>) => Array.from(a);
      const mesh = { positions: list(h.positions), normals: list(h.normals), colors: list(h.colors), skin: list(h.skin), nail: list(h.nail), skinIndex: list(h.skinIndex), skinWeight: list(h.skinWeight), indices: list(h.indices), classes: [...h.classes] };
      writeFileSync(`${target}/${name}.json`, JSON.stringify({ key: baked.key, spec, parents, mesh }));
      expect(h.indices.length).toBe(baked.indices);
    }
  });
});
