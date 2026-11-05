import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { nonUnitNormals, wrongWinding } from "./geometryCheck";
import { axisLines, roundedBox } from "./rounded";
import { triangleCount } from "./slab";

describe("caixa de cantos redondos", () => {
  it("normais para fora, unitárias, e nenhum vértice fora da caixa", () => {
    const g = roundedBox(THREE, { w: 0.7, h: 0.18, d: 0.58, r: 0.045, puff: 0.03, maxCell: 0.3 });
    expect(wrongWinding(THREE, g)).toEqual([]);
    expect(nonUnitNormals(g)).toEqual([]);
    g.computeBoundingBox();
    expect(g.boundingBox!.max.x).toBeCloseTo(0.35, 6);
    expect(g.boundingBox!.min.y).toBeCloseTo(-0.09, 6);
    expect(g.boundingBox!.max.y).toBeGreaterThan(0.09 + 0.02);
    expect(g.boundingBox!.max.y).toBeLessThanOrEqual(0.09 + 0.03 + 1e-9);
  });

  it("o canto é arredondado: nenhum vértice fica a mais de r do núcleo", () => {
    const o = { w: 0.5, h: 0.4, d: 0.3, r: 0.06 };
    const g = roundedBox(THREE, o);
    const pos = g.getAttribute("position");
    for (let i = 0; i < pos.count; i++) {
      const d = [Math.max(0, Math.abs(pos.getX(i)) - (o.w / 2 - o.r)), Math.max(0, Math.abs(pos.getY(i)) - (o.h / 2 - o.r)), Math.max(0, Math.abs(pos.getZ(i)) - (o.d / 2 - o.r))];
      expect(Math.hypot(...d)).toBeLessThanOrEqual(o.r + 1e-6);
    }
  });

  it("`open` tira faces e triângulos; `maxCell` e `soft` os somam", () => {
    const base = { w: 0.7, h: 0.2, d: 0.6, r: 0.04 };
    const full = triangleCount(roundedBox(THREE, base));
    const noBottom = triangleCount(roundedBox(THREE, { ...base, open: { bottom: true } }));
    expect(noBottom).toBeLessThan(full);
    expect(triangleCount(roundedBox(THREE, { ...base, maxCell: 0.2 }))).toBeGreaterThan(full);
    expect(triangleCount(roundedBox(THREE, { ...base, soft: true }))).toBeGreaterThan(full);
    expect(wrongWinding(THREE, roundedBox(THREE, { ...base, open: { bottom: true, back: true }, soft: true }))).toEqual([]);
  });

  it("as linhas de um eixo são crescentes e simétricas", () => {
    const l = axisLines(0.35, 0.045, 0.3);
    for (let i = 1; i < l.length; i++) expect(l[i]).toBeGreaterThan(l[i - 1]);
    l.forEach((v, i) => expect(v).toBeCloseTo(-l[l.length - 1 - i], 9));
  });

  it("UV de mundo anda com a posição; UV de face vai de 0 a 1", () => {
    const f = roundedBox(THREE, { w: 0.4, h: 0.2, d: 0.3, r: 0.03, uv: { mode: "face" } });
    const uv = f.getAttribute("uv");
    for (let i = 0; i < uv.count; i++) {
      expect(uv.getX(i)).toBeGreaterThanOrEqual(-1e-9);
      expect(uv.getX(i)).toBeLessThanOrEqual(1 + 1e-9);
    }
    const w = roundedBox(THREE, { w: 0.4, h: 0.2, d: 0.3, r: 0.03, uv: { mode: "world", tile: 0.5, offset: [1, 0] } });
    const pos = w.getAttribute("position");
    const uw = w.getAttribute("uv");
    for (let i = 0; i < pos.count; i++) if (Math.abs(pos.getY(i) - 0.1) < 1e-6 && Math.abs(w.getAttribute("normal").getY(i) - 1) < 1e-6) expect(uw.getX(i)).toBeCloseTo((pos.getX(i) + 1) / 0.5, 6);
  });
});
