import { blotches, edgeWear, grain, jagged, mulberry, type Draw } from "../../../render/paint";
import type { Cell } from "./assemble";

/**
 * Atlas da muda do TK e do regador (B13), 256 px: o barro do vaso (cal branca perto da borda, musgo no pé), a terra, a folha
 * (verde de planta cuidada, com a nervura), o caule, a etiqueta de papel com a frase da bíblia à mão ("para regar quando
 * voltar · TK"), o verso em branco e o zinco amassado do regador. Células em px (x, y do canto de cima à esquerda).
 */
const SIZE = 256;
const cellAt = (x: number, y: number, w: number, h: number): Cell => ({ u0: x / SIZE + 0.004, u1: (x + w) / SIZE - 0.004, v1: 1 - y / SIZE - 0.004, v0: 1 - (y + h) / SIZE + 0.004 });

export const SEEDLING_CELLS: Record<"clay" | "soil" | "leaf" | "stem" | "tag" | "paper" | "zinc", Cell> = {
  clay: cellAt(0, 0, 128, 64),
  soil: cellAt(0, 64, 64, 64),
  leaf: cellAt(64, 64, 64, 64),
  tag: cellAt(128, 0, 128, 64),
  stem: cellAt(128, 64, 64, 64),
  paper: cellAt(192, 64, 64, 64),
  zinc: cellAt(0, 128, 128, 128),
};

/** Etiqueta (da bíblia §7, literal e em minúsculas como no objeto). */
export const TAG_LINES = ["para regar", "quando voltar", "· TK"] as const;

export const drawSeedlingAtlas: Draw = (g, w) => {
  const r = mulberry(8701);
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
  // barro (u = em volta, v = do pé à borda: o v alto fica em cima do canvas): cal na borda, musgo e sujeira no pé
  cell(0, 0, 128, 64, "#a85a36", () => {
    blotches(g, 128, 64, r, 6, [120, 60, 34], 1.5, 0.45);
    blotches(g, 128, 64, r, 10, [212, 150, 110], 2.2, 0.25);
    const salt = g.createLinearGradient(0, 0, 0, 64);
    salt.addColorStop(0, "rgba(232,224,204,.6)");
    salt.addColorStop(0.35, "rgba(232,224,204,0)");
    g.fillStyle = salt;
    g.fillRect(0, 0, 128, 64);
    const moss = g.createLinearGradient(0, 64, 0, 40);
    moss.addColorStop(0, "rgba(54,72,30,.55)");
    moss.addColorStop(1, "rgba(54,72,30,0)");
    g.fillStyle = moss;
    g.fillRect(0, 40, 128, 24);
    edgeWear(g, 128, 64, r, [90, 50, 30], 4, 0.4);
  });
  cell(0, 64, 64, 64, "#2a1e14", () => {
    blotches(g, 64, 64, r, 6, [80, 62, 44], 1.4, 0.5);
    for (let i = 0; i < 40; i++) {
      g.fillStyle = `rgba(${120 + r() * 60},${96 + r() * 40},70,.5)`;
      g.fillRect(r() * 64, r() * 64, 1 + r() * 2, 1 + r());
    }
  });
  // folha: verde vivo (a única coisa viva e quente da sala fria), nervura clara no meio (u = 0.5)
  cell(64, 64, 64, 64, "#3f6a2a", () => {
    blotches(g, 64, 64, r, 4, [28, 52, 18], 1.5, 0.45);
    blotches(g, 64, 64, r, 6, [150, 190, 90], 2.2, 0.3);
    g.fillStyle = "rgba(184,214,120,.8)";
    g.fillRect(31, 0, 2, 64);
    for (let k = 0; k < 6; k++) {
      g.strokeStyle = "rgba(150,190,90,.4)";
      g.beginPath();
      g.moveTo(32, 8 + k * 9);
      g.lineTo(6, 2 + k * 9);
      g.moveTo(32, 8 + k * 9);
      g.lineTo(58, 2 + k * 9);
      g.stroke();
    }
  });
  cell(128, 0, 128, 64, "#d8caa2", () => {
    blotches(g, 128, 64, r, 5, [150, 124, 78], 1.6, 0.5);
    g.fillStyle = "rgba(60,40,20,.8)";
    g.beginPath();
    g.arc(10, 32, 3, 0, Math.PI * 2);
    g.fill();
    // a frase, à mão: três linhas de lápis, a letra um pouco torta (o desenho é o da bíblia, literal)
    g.fillStyle = "#2a2018";
    g.font = "italic 17px 'Instrument Serif', Georgia, serif";
    g.textBaseline = "alphabetic";
    TAG_LINES.forEach((line, i) => {
      g.save();
      g.translate(22, 20 + i * 18);
      g.rotate((r() - 0.5) * 0.05);
      g.fillText(line, 0, 0);
      g.restore();
    });
    edgeWear(g, 128, 64, r, [120, 92, 52], 4, 0.4);
  });
  cell(128, 64, 64, 64, "#566a34", () => {
    blotches(g, 64, 64, r, 4, [30, 50, 18], 1.5, 0.4);
    for (let x = 0; x < 64; x += 3) {
      g.fillStyle = "rgba(120,150,70,.22)";
      g.fillRect(x, 0, 1, 64);
    }
  });
  cell(192, 64, 64, 64, "#d2c49c", () => {
    blotches(g, 64, 64, r, 4, [150, 124, 78], 1.6, 0.5);
    edgeWear(g, 64, 64, r, [120, 92, 52], 3, 0.4);
  });
  // zinco amassado: cinza-azulado frio, bolhas de ferrugem laranja, riscos
  cell(0, 128, 128, 128, "#62686c", () => {
    blotches(g, 128, 128, r, 5, [34, 38, 42], 1.5, 0.45);
    blotches(g, 128, 128, r, 9, [170, 176, 180], 2.2, 0.25);
    for (let i = 0; i < 22; i++) {
      g.fillStyle = `rgba(150,82,36,${0.3 + r() * 0.4})`;
      jagged(g, r() * 128, r() * 128, 1.5 + r() * 4, r, 7, 1.2, 0.9);
      g.fill();
    }
    for (let i = 0; i < 30; i++) {
      g.fillStyle = "rgba(230,234,236,.3)";
      g.fillRect(r() * 128, r() * 128, 6 + r() * 14, 1);
    }
    edgeWear(g, 128, 128, r, [150, 90, 50], 6, 0.5);
  });
  grain(g, w, w, r, 5);
};
