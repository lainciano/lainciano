import { describe, expect, it } from "vitest";
import { EP1_INITIAL, nightStart } from "./episode";
import { closePose, CLOSE, guestRows, northDoorAction } from "./play";

describe("livro de hóspedes na cena", () => {
  it("antes de assinar, só as linhas antigas; assinado, a linha da pessoa no quarto 12", () => {
    expect(guestRows(EP1_INITIAL, null).map((r) => r.name)).toEqual(["Sr. e Sra. Avelar", "Dr. Nonato", "(ilegível)", "hóspede 0451"]);
    const rows = guestRows({ ...EP1_INITIAL, name: "Lain" }, null);
    expect(rows.at(-1)).toMatchObject({ name: "Lain", time: "12", face: null });
  });

  it("o retrato vai na linha só quando foi desenhado (apagado, some)", () => {
    const face = { width: 96, height: 120 } as unknown as CanvasImageSource;
    expect(guestRows({ ...EP1_INITIAL, name: "Lain", face: true }, null, face).at(-1)?.face).toBe(face);
    expect(guestRows({ ...EP1_INITIAL, name: "Lain", face: false }, null, face).at(-1)?.face).toBeNull();
  });

  it("da noite 2 em diante, as duas linhas antigas na mesma letra, com o nome da noite passada", () => {
    const rows = guestRows({ ...nightStart(2), name: "Lain" }, "Lain");
    expect(rows.filter((r) => r.name === "Lain")).toHaveLength(3);
  });
});

describe("leitura em close", () => {
  it("a câmera fica acima da página, um pouco para o lado de quem olha, e olha para o centro", () => {
    const pose = closePose({ x: 1, y: 1, z: 0 }, { x: 1, z: 2 });
    expect(pose.target).toEqual([1, 1, 0]);
    expect(pose.position[0]).toBeCloseTo(1);
    expect(pose.position[1]).toBeCloseTo(1 + CLOSE.lift);
    expect(pose.position[2]).toBeCloseTo(CLOSE.back);
  });

  it("a página clara pede menos exposição (prova B2: livro 0,72; com as luzes reais do balcão, 0,5)", () => {
    expect(CLOSE.exposure).toBeGreaterThanOrEqual(0.4);
    expect(CLOSE.exposure).toBeLessThan(1);
    expect(closePose({ x: 1, y: 1, z: 0 }, { x: 1, z: 2 }).exposure).toBe(CLOSE.exposure);
  });

  it("de cima, sem direção, não quebra", () => {
    const pose = closePose({ x: 0, y: 0.9, z: 0 }, { x: 0, z: 0 }, 0.3, 0.1);
    expect(pose.position.every(Number.isFinite)).toBe(true);
  });
});

describe("porta norte depois da mestra", () => {
  it("enquanto o cartão do fim não apareceu, atravessar não leva à ala (o dono pulou o fim apertando E de novo)", () => {
    expect(northDoorAction({ north: false }, false)).toBe("tentar");
    expect(northDoorAction({ north: true }, true)).toBe("esperar");
    expect(northDoorAction({ north: true }, false)).toBe("entrar");
  });
});
