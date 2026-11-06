import { blotches, edgeWear, grain, jagged, mulberry, type Draw } from "../paint";
import type { Cell } from "../assemble";

/**
 * Atlas da vitrine do kit (B13), 128 px, 2 × 2 de 64: o acabamento da caixa (esmalte que amarelou, lascado até a ferrugem nas
 * quinas, gasto onde a mão pega), o fundo do vão (mais escuro e manchado), o latão dos puxadores e o preto fosco do rodapé.
 * A variante troca a paleta (`esmalte` = armário de enfermaria; `madeira` = a mesma caixa em nogueira escura, para o Relicário).
 */
export type VitrineVariant = "esmalte" | "madeira";
export type VitrinePalette = { paint: [number, number, number]; paintHi: [number, number, number]; back: [number, number, number]; chip: [number, number, number]; wood: boolean };

export const VITRINE_PALETTES: Record<VitrineVariant, VitrinePalette> = {
  // cinza-esverdeado frio que amarelou, como o resto do prédio
  esmalte: { paint: [122, 132, 120], paintHi: [176, 178, 156], back: [70, 78, 70], chip: [96, 70, 46], wood: false },
  madeira: { paint: [64, 40, 24], paintHi: [110, 74, 44], back: [38, 26, 18], chip: [150, 112, 70], wood: true },
};

export const VITRINE_CELLS: Record<"paint" | "back" | "brass" | "dark", Cell> = {
  paint: { u0: 0.004, u1: 0.496, v0: 0.504, v1: 0.996 },
  back: { u0: 0.504, u1: 0.996, v0: 0.504, v1: 0.996 },
  brass: { u0: 0.004, u1: 0.496, v0: 0.004, v1: 0.496 },
  dark: { u0: 0.504, u1: 0.996, v0: 0.004, v1: 0.496 },
};

const css = (c: readonly number[], a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

export const drawVitrineAtlas = (variant: VitrineVariant, seed: number): Draw => (g, w) => {
  const P = VITRINE_PALETTES[variant];
  const r = mulberry(seed);
  const s = w / 2;
  const cell = (x: number, y: number, base: string, fn: () => void) => {
    g.save();
    g.translate(x, y);
    g.beginPath();
    g.rect(0, 0, s, s);
    g.clip();
    g.fillStyle = base;
    g.fillRect(0, 0, s, s);
    fn();
    g.restore();
  };
  // acabamento: o esmalte (ou o verniz) com manchas, escorridos, lascas até a ferrugem e a borda gasta
  cell(0, 0, css(P.paint), () => {
    blotches(g, s, s, r, 5, [P.paintHi[0], P.paintHi[1], P.paintHi[2]], 1.6, 0.4);
    blotches(g, s, s, r, 9, [48, 44, 32], 1.8, 0.22);
    if (P.wood) {
      for (let y = 0; y < s; y += 2) {
        g.fillStyle = `rgba(20,10,4,${0.1 + r() * 0.16})`;
        g.fillRect(0, y, s, 1);
      }
    }
    for (let i = 0; i < 14; i++) {
      g.fillStyle = css(P.chip, 0.3 + r() * 0.3);
      jagged(g, r() * s, r() * s, 1 + r() * 3, r, 7, 1.3, 0.9);
      g.fill();
    }
    for (let i = 0; i < 8; i++) {
      g.fillStyle = "rgba(70,52,30,.35)";
      g.fillRect(r() * s, r() * s * 0.5, 1, 6 + r() * 20);
    }
    edgeWear(g, s, s, r, [P.chip[0], P.chip[1], P.chip[2]], 6, 0.55);
  });
  // fundo do vão: escuro, com a sombra das prateleiras e a mancha de umidade
  cell(s, 0, css(P.back), () => {
    blotches(g, s, s, r, 4, [20, 20, 16], 1.4, 0.45);
    blotches(g, s, s, r, 8, [150, 140, 110], 2.2, 0.2);
    for (let i = 0; i < 6; i++) {
      g.fillStyle = "rgba(10,8,6,.3)";
      g.fillRect(0, r() * s, s, 1 + r() * 2);
    }
  });
  // latão do puxador: escuro de uso, claro onde o polegar passa
  cell(0, s, "#8a6a2c", () => {
    const lg = g.createLinearGradient(0, 0, s, s);
    lg.addColorStop(0, "rgba(230,196,110,.55)");
    lg.addColorStop(0.5, "rgba(60,40,14,.25)");
    lg.addColorStop(1, "rgba(200,164,84,.4)");
    g.fillStyle = lg;
    g.fillRect(0, 0, s, s);
    blotches(g, s, s, r, 4, [52, 40, 18], 1.5, 0.4);
  });
  cell(s, s, "#14130f", () => {
    blotches(g, s, s, r, 4, [54, 50, 40], 1.6, 0.3);
  });
  grain(g, w, w, r, 6);
};
