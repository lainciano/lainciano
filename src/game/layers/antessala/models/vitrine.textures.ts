import { blotches, edgeWear, grain, jagged, mulberry, type Draw } from "../../../render/paint";
import { atlasCell, type Cell } from "./assemble";

/**
 * Atlas do que há DENTRO da vitrine de remédios (B13), 256 px, 4 × 4 de 64: o vidro âmbar, azul-cobalto e verde dos frascos
 * (com o rótulo de papel que amarelou, a letra apagada, e o rótulo descolado numa ponta), a caixa de papelão, a pedra da
 * relíquia do Limiar com a lua crescente riscada, o feltro do pedestal, a lata e a rolha. As células dos frascos guardam o
 * rótulo na metade de baixo do v (o `LatheGeometry` leva o v pelo índice do perfil: 0 = base, 1 = boca).
 */
export const CABINET_CELLS = {
  amber: atlasCell(4, 4, 0),
  cobalt: atlasCell(4, 4, 1),
  green: atlasCell(4, 4, 2),
  box: atlasCell(4, 4, 3),
  stone: atlasCell(4, 4, 4),
  felt: atlasCell(4, 4, 5),
  tin: atlasCell(4, 4, 6),
  cork: atlasCell(4, 4, 7),
} satisfies Record<string, Cell>;

export const drawCabinetAtlas: Draw = (g, w) => {
  const r = mulberry(8801);
  const s = w / 4;
  const at = (i: number) => [(i % 4) * s, Math.floor(i / 4) * s] as const;
  const cell = (i: number, base: string, fn: () => void) => {
    const [x, y] = at(i);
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
  /** Frasco: vidro escuro com um clarão vertical (a janela refletida) e o rótulo de papel na metade de baixo. */
  const bottle = (i: number, glass: string, hi: string) => {
    cell(i, glass, () => {
      blotches(g, s, s, r, 4, [10, 8, 6], 1.5, 0.4);
      const lg = g.createLinearGradient(0, 0, s, 0);
      lg.addColorStop(0, "rgba(255,255,255,0)");
      lg.addColorStop(0.3, hi);
      lg.addColorStop(0.42, "rgba(255,255,255,0)");
      lg.addColorStop(1, "rgba(0,0,0,.25)");
      g.fillStyle = lg;
      g.fillRect(0, 0, s, s);
      // rótulo: da base do corpo até a metade do v; o v = 0 está embaixo do canvas (o canvas desce)
      // o corpo do frasco ocupa v de 0 a 1/3 (o perfil tem 4 pontos): a faixa do rótulo é a de baixo do canvas (y = 0,70 a 0,94)
      g.fillStyle = "#b8a878";
      g.fillRect(0, s * 0.7, s, s * 0.24);
      blotches(g, s, s * 0.24, r, 4, [92, 70, 38], 1.6, 0.5);
      g.fillStyle = "rgba(48,36,22,.7)";
      for (let k = 0; k < 3; k++) g.fillRect(s * 0.12, s * (0.76 + k * 0.05), s * (0.3 + r() * 0.4), 1.5);
      g.fillStyle = "rgba(120,36,24,.7)";
      g.fillRect(s * 0.1, s * 0.71, s * 0.8, 2);
      // ponta do rótulo descolada
      g.fillStyle = "rgba(10,8,6,.5)";
      g.fillRect(s * 0.78, s * 0.7, s * 0.22, s * 0.07);
    });
  };
  bottle(0, "#3a2410", "rgba(255,214,150,.5)");
  bottle(1, "#10204a", "rgba(170,200,255,.5)");
  bottle(2, "#1e3a26", "rgba(190,240,200,.45)");
  cell(3, "#8a7a58", () => {
    blotches(g, s, s, r, 4, [52, 40, 24], 1.5, 0.4);
    g.fillStyle = "rgba(52,36,22,.6)";
    g.fillRect(s * 0.14, s * 0.3, s * 0.72, 2);
    g.fillRect(s * 0.14, s * 0.42, s * 0.5, 1.5);
    g.fillStyle = "rgba(120,36,24,.55)";
    g.fillRect(s * 0.14, s * 0.62, s * 0.3, s * 0.1);
    edgeWear(g, s, s, r, [182, 164, 120], 4, 0.5);
  });
  // a pedra do Limiar: cinza-claro de rio, um pouco de ocre, e a lua crescente (☾) riscada fundo no meio
  cell(4, "#8e8a80", () => {
    blotches(g, s, s, r, 4, [62, 58, 50], 1.5, 0.45);
    blotches(g, s, s, r, 8, [214, 206, 188], 2.2, 0.28);
    for (let i = 0; i < 20; i++) {
      g.fillStyle = `rgba(30,26,20,${0.15 + r() * 0.3})`;
      jagged(g, r() * s, r() * s, 1 + r() * 2, r, 6, 1, 1);
      g.fill();
    }
    g.save();
    g.translate(s / 2, s / 2);
    g.fillStyle = "rgba(30,24,16,.92)";
    g.beginPath();
    g.arc(0, 0, s * 0.3, 0, Math.PI * 2);
    g.fill();
    g.globalCompositeOperation = "destination-out";
    g.restore();
    // crescente: o disco menos um disco deslocado (pinta de novo o fundo no lugar do recorte)
    g.save();
    g.translate(s / 2, s / 2);
    g.beginPath();
    g.arc(s * 0.09, -s * 0.04, s * 0.26, 0, Math.PI * 2);
    g.fillStyle = "#8e8a80";
    g.fill();
    g.restore();
    blotches(g, s, s, r, 8, [214, 206, 188], 2.4, 0.18);
  });
  cell(5, "#4a1a1c", () => {
    blotches(g, s, s, r, 4, [110, 40, 36], 1.6, 0.4);
    for (let k = 0; k < 90; k++) {
      g.fillStyle = `rgba(150,60,54,${0.2 + r() * 0.2})`;
      g.fillRect(r() * s, r() * s, 1, 1);
    }
  });
  cell(6, "#7e8078", () => {
    blotches(g, s, s, r, 4, [40, 40, 34], 1.5, 0.45);
    g.fillStyle = "rgba(150,88,40,.4)";
    for (let k = 0; k < 8; k++) g.fillRect(r() * s, r() * s, 2 + r() * 5, 1 + r() * 2);
    edgeWear(g, s, s, r, [160, 150, 130], 4, 0.4);
  });
  cell(7, "#8a6a40", () => {
    blotches(g, s, s, r, 5, [50, 34, 16], 1.5, 0.5);
  });
  grain(g, w, w, r, 5);
};
