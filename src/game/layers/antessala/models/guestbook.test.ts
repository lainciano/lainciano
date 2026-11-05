import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { GUESTBOOK, pageBlocks, PAGE_PROFILE, pageHeightAt } from "./guestbook";
import { EDGE } from "./guestbook.textures";

describe("livro de visitas · folhas", () => {
  it("o perfil tem calha funda, crista a poucos centímetros do meio e baixa até a borda", () => {
    const h = PAGE_PROFILE.map(([, y]) => y);
    const crest = h.indexOf(Math.max(...h));
    expect(crest).toBeGreaterThan(0);
    expect(crest).toBeLessThan(h.length - 1);
    expect(h[0]).toBeLessThan(h[crest] * 0.5);
    for (let i = crest; i < h.length - 1; i++) expect(h[i + 1]).toBeLessThan(h[i]);
    expect(PAGE_PROFILE[PAGE_PROFILE.length - 1][0]).toBeCloseTo(GUESTBOOK.pw, 9);
  });

  it("pageHeightAt interpola o perfil e prende nas pontas", () => {
    expect(pageHeightAt(-1)).toBe(PAGE_PROFILE[0][1]);
    expect(pageHeightAt(9)).toBe(PAGE_PROFILE[PAGE_PROFILE.length - 1][1]);
    for (const [s, y] of PAGE_PROFILE) expect(pageHeightAt(s)).toBeCloseTo(y, 9);
    const mid = (PAGE_PROFILE[2][1] + PAGE_PROFILE[3][1]) / 2;
    expect(pageHeightAt((PAGE_PROFILE[2][0] + PAGE_PROFILE[3][0]) / 2)).toBeCloseTo(mid, 9);
  });

  it("os blocos são simétricos, ficam sobre a tábua e leem o espelho (alto) ou o corte (faixa de baixo)", () => {
    const g = pageBlocks(THREE);
    const pos = g.getAttribute("position");
    const uv = g.getAttribute("uv");
    const nor = g.getAttribute("normal");
    const base = GUESTBOOK.lift + GUESTBOOK.board;
    let left = 0;
    let right = 0;
    for (let i = 0; i < pos.count; i++) {
      expect(pos.getY(i)).toBeGreaterThanOrEqual(base - 1e-9);
      expect(Math.abs(pos.getX(i))).toBeLessThanOrEqual(GUESTBOOK.pw + 1e-6);
      expect(Math.abs(pos.getZ(i))).toBeLessThanOrEqual(GUESTBOOK.pd / 2 + 1e-6);
      if (pos.getX(i) < 0) left++;
      if (pos.getX(i) > 0) right++;
      expect(uv.getX(i)).toBeGreaterThanOrEqual(0);
      expect(uv.getX(i)).toBeLessThanOrEqual(1);
      expect(uv.getY(i)).toBeGreaterThanOrEqual(0);
      expect(uv.getY(i)).toBeLessThanOrEqual(1);
      // tampo = normal para cima (lê o espelho, v >= EDGE); os cortes (frente, trás, fora) leem a faixa de baixo (v <= EDGE)
      if (nor.getY(i) > 0.01) expect(uv.getY(i)).toBeGreaterThanOrEqual(EDGE - 1e-9);
      else expect(uv.getY(i)).toBeLessThanOrEqual(EDGE + 1e-9);
    }
    expect(left).toBe(right);
    // o espelho da esquerda lê a metade esquerda da textura, o da direita a direita
    for (let i = 0; i < pos.count; i++) if (Math.abs(pos.getZ(i)) < 1e-9) expect(uv.getX(i) < 0.5).toBe(pos.getX(i) < 0);
  });
});
