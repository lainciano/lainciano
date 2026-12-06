import { describe, expect, it } from "vitest";
import { BONE_INDEX, BONES, boneLength, DOG, LEGS, restWorld, type BoneId } from "./skeleton";

const at = (id: BoneId) => BONES[BONE_INDEX[id]].head;
const dist = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

describe("esqueleto do Vigia", () => {
  it("32 ossos, ids únicos, pai antes do filho", () => {
    expect(BONES.length).toBe(32);
    expect(new Set(BONES.map((b) => b.id)).size).toBe(32);
    BONES.forEach((b, i) => {
      if (b.parent) expect(BONE_INDEX[b.parent]).toBeLessThan(i);
    });
    expect(BONES[0].parent).toBeNull();
    expect(restWorld().length).toBe(32 * 3);
  });
  it("simétrico em x", () => {
    for (const b of BONES) {
      if (!b.id.endsWith("L")) continue;
      const r = at((b.id.slice(0, -1) + "R") as BoneId);
      expect(r[0]).toBeCloseTo(-b.head[0], 6);
      expect(r[1]).toBeCloseTo(b.head[1], 6);
      expect(r[2]).toBeCloseTo(b.head[2], 6);
    }
  });
  it("proporções: cernelha, tronco, rabo", () => {
    expect(at("chest")[1]).toBeGreaterThanOrEqual(0.5);
    expect(at("chest")[1]).toBeLessThanOrEqual(0.58);
    expect(Math.abs(at("chest")[2] - at("hips")[2])).toBeGreaterThan(0.45);
    expect(Math.abs(at("chest")[2] - at("hips")[2])).toBeLessThan(0.51);
    expect((at("chest")[2] + at("hips")[2]) / 2).toBeCloseTo(0, 6);
    const tail = boneLength("tail1") + boneLength("tail2") + boneLength("tail3") + boneLength("tail4");
    expect(Math.abs(tail - DOG.tail)).toBeLessThanOrEqual(0.02);
  });
  it("patas no chão e pernas com folga para dobrar (≥ 4%)", () => {
    for (const leg of Object.values(LEGS)) {
      expect(leg.restFoot[1]).toBe(0);
      const l1 = dist(at(leg.root), at(leg.mid));
      const l2 = dist(at(leg.mid), at(leg.end));
      expect((l1 + l2) / dist(at(leg.root), at(leg.end))).toBeGreaterThanOrEqual(1.04);
    }
  });
  it("a língua é filha da mandíbula", () => {
    expect(BONES[BONE_INDEX.tongue].parent).toBe("jaw");
  });
});
