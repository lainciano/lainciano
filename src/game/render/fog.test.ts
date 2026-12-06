import { describe, expect, it } from "vitest";
import { FOG_CONES, FOG_BEAMS, fogFragment, packFog, type FogSpec } from "./fog";

const SPEC: FogSpec = {
  cones: [{ at: [0, 2.3, 0], dir: [0, -1, 0], outer: 0.9, inner: 0.5, color: [1, 0.62, 0.3], power: 1, group: "A", block: { min: [-1, 0, -0.3], max: [1, 0.86, 0.3] } }],
  beams: [{ dir: [0.6, -0.5, 0.2], plane: { axis: "x", at: -2.25 }, rect: [0.9, 2.1, -1.2, 0.4], bars: { spacing: 0.137, width: 0.12 }, color: [0.3, 0.46, 0.78], power: 1, group: "B" }],
  dust: 1,
  ambient: [0.0035, 0.0042, 0.0052],
  reach: 5.5,
};

describe("névoa volumétrica (M1, prova B §1.7)", () => {
  it("empacota até 2 cones e 2 fachos em arrays de tamanho fixo; o que sobra fica apagado", () => {
    const p = packFog(SPEC, { A: 1, B: 0.5 });
    expect(p.coneCount).toBe(1);
    expect(p.beamCount).toBe(1);
    expect(p.coneAt).toHaveLength(FOG_CONES * 3);
    expect(p.beamDir).toHaveLength(FOG_BEAMS * 3);
    // o peso do grupo entra na cor: o facho do grupo B pela metade
    expect(p.beamColor.slice(0, 3)).toEqual([0.15, 0.23, 0.39]);
    // cosseno dos ângulos (dentro > fora)
    expect(p.coneCos[0]).toBeCloseTo(Math.cos(0.9));
    expect(p.coneCos[1]).toBeCloseTo(Math.cos(0.5));
    // o eixo do plano do facho: x = 0, z = 1
    expect(p.beamPlane.slice(0, 2)).toEqual([0, -2.25]);
  });

  it("sem névoa (nível baixo ou sala sem volumes) não monta o passe", () => {
    expect(packFog(null, { A: 1, B: 1 }).coneCount).toBe(0);
    expect(fogFragment(0)).toBe(null);
  });

  it("o shader leva o número de passos do nível e a reprojeção do quadro anterior", () => {
    const fs = fogFragment(28) as string;
    expect(fs).toContain("for (int i = 0; i < 28; i++)");
    expect(fs).toContain("prevVP");
    expect(fs).toContain("tHistory");
  });
});
