import { describe, expect, it } from "vitest";
import { hearingAt } from "./zones";

describe("hearingAt · zona do ouvido", () => {
  it("hotel: portaria, copa, varanda e o ônibus pela posição", () => {
    expect(hearingAt("hotel", 0, 0)?.zone).toBe("portaria");
    expect(hearingAt("hotel", 3.4, 1)?.zone).toBe("copa");
    expect(hearingAt("hotel", 0, 3.6)?.zone).toBe("varanda");
    expect(hearingAt("hotel", 40, 1.5)?.zone).toBe("onibus");
  });

  it("perto da janela da portaria as gotas no vidro sobem; no balcão, longe, não", () => {
    const near = hearingAt("hotel", -1.9, -0.9)!;
    const far = hearingAt("hotel", 1.9, 1.5)!;
    expect(near.zone).toBe("portaria");
    expect(near.window).toBeGreaterThan(0.7);
    expect(far.window).toBe(0);
  });

  it("ala: saguão, corredor, quartos, leitura e sacada", () => {
    expect(hearingAt("ala", 0, -3)?.zone).toBe("saguao");
    expect(hearingAt("ala", 0, -6.6)?.zone).toBe("corredor");
    expect(hearingAt("ala", 1, -9)?.zone).toBe("quarto");
    expect(hearingAt("ala", 8.5, -7)?.zone).toBe("quarto");
    expect(hearingAt("ala", -9, -7)?.zone).toBe("leitura");
    expect(hearingAt("ala", 8, -4.4)?.zone).toBe("sacada");
  });

  it("camada sem mapa de som (a sala cinza) não tem zona; posição inválida cai na sala neutra", () => {
    expect(hearingAt("cinza", 0, 0)).toBeNull();
    expect(hearingAt("hotel", Number.NaN, 0)?.zone).toBe("portaria");
  });

  it("a abertura para fora anda com o jogador: varanda aberta, porta sul entreaberta, fundo da casa fechado", () => {
    expect(hearingAt("hotel", 0, 4.5)!.open).toBeGreaterThan(0.9);
    const porta = hearingAt("hotel", 0, 2.3)!;
    const balcao = hearingAt("hotel", 1, -1.2)!;
    expect(porta.zone).toBe("portaria");
    expect(porta.open).toBeGreaterThan(0.4);
    expect(balcao.open).toBeLessThan(0.1);
    expect(hearingAt("ala", 0, -6.6)!.open).toBe(0);
    expect(hearingAt("ala", 8, -4.4)!.open).toBe(1);
  });
});
