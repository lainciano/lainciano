import { blotches, edgeWear, grain, jagged, mulberry, type Draw } from "../../../render/paint";
import type { Cell } from "./assemble";

/**
 * Atlas do cabideiro (B13), 256 px: a lã do casaco (sarja, marrom-oliva que ficou claro nos ombros e escuro na barra), o feltro
 * preto do chapéu, a madeira escura do cabideiro, o latão dos ganchos, a fita do chapéu (gorgorão) e o chifre dos botões.
 * Células em px (x, y do canto de cima à esquerda).
 */
const SIZE = 256;
const cellAt = (x: number, y: number, w: number, h: number): Cell => ({ u0: x / SIZE + 0.004, u1: (x + w) / SIZE - 0.004, v1: 1 - y / SIZE - 0.004, v0: 1 - (y + h) / SIZE + 0.004 });

export const COAT_CELLS: Record<"wool" | "felt" | "wood" | "brass" | "ribbon" | "horn" | "lapel", Cell> = {
  wool: cellAt(0, 0, 128, 128),
  felt: cellAt(128, 0, 128, 128),
  wood: cellAt(0, 128, 128, 128),
  brass: cellAt(128, 128, 64, 64),
  ribbon: cellAt(192, 128, 64, 64),
  horn: cellAt(128, 192, 64, 64),
  lapel: cellAt(192, 192, 64, 64),
};

export const drawCoatRackAtlas: Draw = (g, w) => {
  const r = mulberry(8601);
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
  // lã: marrom-oliva (quente, é do lainciano), sarja em diagonal, ombro clareado (v alto = em cima) e barra suja
  cell(0, 0, 128, 128, "#54422c", () => {
    for (let y = -128; y < 256; y += 3) {
      g.strokeStyle = y % 6 === 0 ? "rgba(140,116,76,.14)" : "rgba(10,6,2,.22)";
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(128, y + 128);
      g.stroke();
    }
    blotches(g, 128, 128, r, 6, [28, 24, 14], 1.5, 0.4);
    blotches(g, 128, 128, r, 12, [150, 126, 84], 2.2, 0.12);
    const sheen = g.createLinearGradient(0, 0, 0, 128);
    sheen.addColorStop(0, "rgba(150,126,84,.22)");
    sheen.addColorStop(0.4, "rgba(150,126,84,0)");
    sheen.addColorStop(1, "rgba(10,6,2,.4)");
    g.fillStyle = sheen;
    g.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 90; i++) {
      g.fillStyle = `rgba(${150 + r() * 40},${136 + r() * 40},${104 + r() * 40},${0.12 + r() * 0.2})`;
      g.fillRect(r() * 128, r() * 128, 1, 1 + r() * 2);
    }
  });
  // feltro preto: quase sem cor, com a escova e o brilho de quem passou a mão
  cell(128, 0, 128, 128, "#14120f", () => {
    blotches(g, 128, 128, r, 6, [58, 52, 44], 1.6, 0.35);
    blotches(g, 128, 128, r, 14, [96, 88, 76], 2.4, 0.2);
    for (let i = 0; i < 90; i++) {
      g.fillStyle = `rgba(110,102,90,${0.15 + r() * 0.25})`;
      g.fillRect(r() * 128, r() * 128, 1 + r() * 2, 1);
    }
    edgeWear(g, 128, 128, r, [78, 70, 60], 8, 0.4);
  });
  // madeira escura do cabideiro, veio ao longo do u
  cell(0, 128, 128, 128, "#2e1d12", () => {
    for (let x = 0; x < 128; x += 2) {
      g.fillStyle = `rgba(${10 + r() * 20},${6 + r() * 10},3,${0.2 + r() * 0.3})`;
      g.fillRect(x, 0, 1, 128);
    }
    blotches(g, 128, 128, r, 5, [120, 84, 52], 2, 0.3);
    blotches(g, 128, 128, r, 8, [10, 6, 2], 1.6, 0.3);
    edgeWear(g, 128, 128, r, [136, 100, 62], 6, 0.4);
  });
  cell(128, 128, 64, 64, "#8a6a2c", () => {
    const lg = g.createLinearGradient(0, 0, 64, 64);
    lg.addColorStop(0, "rgba(236,204,120,.5)");
    lg.addColorStop(0.5, "rgba(52,36,12,.3)");
    lg.addColorStop(1, "rgba(210,172,90,.4)");
    g.fillStyle = lg;
    g.fillRect(0, 0, 64, 64);
    blotches(g, 64, 64, r, 4, [44, 32, 12], 1.5, 0.4);
  });
  // gorgorão: nervuras finas ao longo da fita, cinza-chumbo
  cell(192, 128, 64, 64, "#26262a", () => {
    for (let y = 0; y < 64; y += 2) {
      g.fillStyle = y % 4 === 0 ? "rgba(120,120,128,.35)" : "rgba(6,6,8,.4)";
      g.fillRect(0, y, 64, 1);
    }
    blotches(g, 64, 64, r, 4, [70, 68, 60], 1.8, 0.25);
  });
  cell(128, 192, 64, 64, "#6a5a3c", () => {
    blotches(g, 64, 64, r, 3, [150, 128, 90], 1.5, 0.4);
    jagged(g, 32, 32, 18, r, 8, 1, 1);
    g.fillStyle = "rgba(220,196,150,.4)";
    g.fill();
  });
  // lapela, gola e aba do bolso: a mesma lã um tom mais clara (a escova gasta o pano onde a mão passa)
  cell(192, 192, 64, 64, "#7a6444", () => {
    for (let y = -64; y < 128; y += 3) {
      g.strokeStyle = y % 6 === 0 ? "rgba(190,164,116,.2)" : "rgba(30,20,10,.2)";
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(64, y + 64);
      g.stroke();
    }
    blotches(g, 64, 64, r, 4, [40, 30, 18], 1.5, 0.3);
    blotches(g, 64, 64, r, 8, [190, 164, 116], 2.2, 0.2);
  });
  grain(g, w, w, r, 5);
};
