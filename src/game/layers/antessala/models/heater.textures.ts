import { blotches, edgeWear, grain, jagged, mulberry, type Draw } from "../../../render/paint";
import type { Cell } from "./assemble";

/**
 * Texturas do aquecedor elétrico (B12). O atlas (128 px, 2 × 2 de 64) junta o esmalte creme amarelado da carcaça (com a
 * ferrugem que sobe dos pés e dos cantos), o preto fosco do arame e dos pés, o aço escovado do refletor e a baquelite das
 * rodinhas. A resistência é uma textura à parte (64 px) numa malha sem luz: o laranja vivo com as voltas escuras da espiral.
 */
export const HEATER_CELLS: Record<"enamel" | "dark" | "steel" | "bakelite" | "louver", Cell> = {
  enamel: { u0: 0.004, u1: 0.496, v0: 0.504, v1: 0.996 },
  dark: { u0: 0.504, u1: 0.996, v0: 0.504, v1: 0.996 },
  steel: { u0: 0.004, u1: 0.496, v0: 0.254, v1: 0.496 },
  bakelite: { u0: 0.504, u1: 0.996, v0: 0.254, v1: 0.496 },
  louver: { u0: 0.004, u1: 0.496, v0: 0.004, v1: 0.246 },
};

export const drawHeaterAtlas: Draw = (g, w) => {
  const r = mulberry(8301);
  const s = w / 2;
  const q = w / 4;
  /** Uma célula em pixels do canvas (x, y do canto de cima à esquerda), recortada e com o fundo `base`. */
  const cell = (x: number, y: number, cw: number, ch: number, base: string, fn: () => void) => {
    g.save();
    g.translate(x, y);
    g.beginPath();
    g.rect(0, 0, cw, ch);
    g.clip();
    g.fillStyle = base;
    g.fillRect(0, 0, cw, ch);
    fn();
    g.restore();
  };
  // esmalte: creme que amarelou, ferrugem subindo do pé (v cresce para cima: o pé fica no fim da célula)
  const enamel = (cw: number, ch: number) => {
    blotches(g, cw, ch, r, 5, [150, 126, 78], 1.5, 0.42);
    blotches(g, cw, ch, r, 10, [226, 214, 176], 2.2, 0.18);
    for (let i = 0; i < 26; i++) {
      g.fillStyle = `rgba(112,62,30,${0.25 + r() * 0.35})`;
      jagged(g, r() * cw, ch - r() * ch * 0.24, 1.5 + r() * 4.5, r, 8, 1.4, 1);
      g.fill();
    }
    for (let i = 0; i < 12; i++) {
      g.fillStyle = "rgba(60,36,20,.5)";
      g.fillRect(r() * cw, ch * 0.7 + r() * ch * 0.3, 1, 3 + r() * 12);
    }
    edgeWear(g, cw, ch, r, [118, 74, 40], 8, 0.55);
  };
  cell(0, 0, s, s, "#b8a982", () => enamel(s, s));
  cell(s, 0, s, s, "#161513", () => {
    blotches(g, s, s, r, 4, [58, 54, 46], 1.6, 0.35);
    for (let i = 0; i < 40; i++) {
      g.fillStyle = "rgba(130,92,58,.5)";
      g.fillRect(r() * s, r() * s, 1 + r() * 2, 1);
    }
    edgeWear(g, s, s, r, [86, 70, 52], 6, 0.4);
  });
  // aço escovado do refletor: fio fino e quase liso, com o escurecido atrás da resistência
  cell(0, s, s, q, "#a6a49a", () => {
    for (let y = 0; y < q; y += 2) {
      g.fillStyle = y % 4 === 0 ? "rgba(255,252,236,.1)" : "rgba(40,38,30,.07)";
      g.fillRect(0, y, s, 1);
    }
    blotches(g, s, q, r, 5, [86, 58, 34], 1.5, 0.38);
    const burn = g.createRadialGradient(s / 2, q / 2, 4, s / 2, q / 2, s * 0.55);
    burn.addColorStop(0, "rgba(184,104,36,.5)");
    burn.addColorStop(1, "rgba(184,104,36,0)");
    g.fillStyle = burn;
    g.fillRect(0, 0, s, q);
  });
  cell(s, s, s, q, "#2e1d12", () => {
    blotches(g, s, q, r, 4, [96, 66, 40], 1.6, 0.3);
    for (let x = 0; x < s; x += 4) {
      g.fillStyle = "rgba(14,8,4,.55)";
      g.fillRect(x, 0, 1, q);
    }
    edgeWear(g, s, q, r, [128, 92, 60], 6, 0.4);
  });
  // lateral com as venezianas: o alto da lateral (v alto = em cima da célula) leva sete frestas escuras
  cell(0, s + q, s, q, "#b8a982", () => {
    enamel(s, q);
    for (let i = 0; i < 7; i++) {
      const y = q * 0.1 + i * q * 0.075;
      g.fillStyle = "#1c1814";
      g.fillRect(s * 0.18, y, s * 0.64, q * 0.04);
      g.fillStyle = "rgba(236,226,190,.5)";
      g.fillRect(s * 0.18, y + q * 0.04, s * 0.64, 1);
    }
  });
  grain(g, w, w, r, 7);
};

/** A resistência: laranja incandescente com as voltas da espiral em bandas escuras (v corre ao longo da vareta). */
export const drawCoil: Draw = (g, w, h) => {
  const r = mulberry(8311);
  g.fillStyle = "#ff7a2a";
  g.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 4) {
    g.fillStyle = "rgba(120,26,4,.7)";
    g.fillRect(0, y, w, 1);
    g.fillStyle = "rgba(255,214,120,.5)";
    g.fillRect(0, y + 2, w, 1);
  }
  // mais quente no meio da vareta, mais escura nas pontas
  const heat = g.createLinearGradient(0, 0, 0, h);
  heat.addColorStop(0, "rgba(140,30,4,.5)");
  heat.addColorStop(0.5, "rgba(255,200,90,.18)");
  heat.addColorStop(1, "rgba(140,30,4,.5)");
  g.fillStyle = heat;
  g.fillRect(0, 0, w, h);
  grain(g, w, h, r, 10);
};
