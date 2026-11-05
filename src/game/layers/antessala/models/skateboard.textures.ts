import { blotches, edgeWear, grain, jagged, mulberry, type Draw } from "../../../render/paint";
import type { Cell } from "./assemble";

/**
 * Atlas do shape de skate (B12), 256 px em três faixas de 86: a ARTE de baixo (a que fica para o quarto), a LIXA de cima com
 * o mapa do sanatório riscado à mão (o verso: a B16 vira o shape para mostrá-lo) e o corte lateral (as folhas de compensado).
 * O desenho é em milímetros do shape (800 × 200), esticado em cada faixa. Sem marca nem letra.
 */
export const SHAPE_CELLS: Record<"art" | "map" | "edge", Cell> = {
  art: { u0: 0.004, u1: 0.996, v0: 0.668, v1: 0.996 },
  map: { u0: 0.004, u1: 0.996, v0: 0.336, v1: 0.664 },
  edge: { u0: 0.004, u1: 0.996, v0: 0.004, v1: 0.332 },
};
export const SHAPE_MM = { w: 800, h: 200 } as const;

/** Os cômodos do mapa (retângulos em mm do shape): a planta é de quem andou pelo prédio, não de arquiteto. */
export const MAP_ROOMS: readonly { id: string; x: number; y: number; w: number; h: number }[] = [
  { id: "recepcao", x: 330, y: 70, w: 120, h: 90 },
  { id: "ala-a", x: 470, y: 30, w: 150, h: 60 },
  { id: "ala-b", x: 470, y: 110, w: 150, h: 60 },
  { id: "pateo", x: 120, y: 60, w: 190, h: 110 },
  { id: "porao", x: 640, y: 120, w: 90, h: 55 },
];

export const drawShapeAtlas: Draw = (g, w, h) => {
  const r = mulberry(8501);
  const band = h / 3;
  const run = (row: number, fn: () => void) => {
    g.save();
    g.beginPath();
    g.rect(0, row * band, w, band);
    g.clip();
    g.translate(0, row * band);
    g.scale(w / SHAPE_MM.w, band / SHAPE_MM.h);
    fn();
    g.restore();
  };
  // ---- arte (faixa de cima): índigo com um sol cortado ao meio, listras na diagonal e adesivos descascados
  run(0, () => {
    g.fillStyle = "#1d2a3a";
    g.fillRect(0, 0, SHAPE_MM.w, SHAPE_MM.h);
    for (let i = -4; i < 14; i++) {
      g.fillStyle = i % 2 ? "rgba(224,170,70,.22)" : "rgba(10,14,22,.3)";
      g.beginPath();
      g.moveTo(i * 70, 0);
      g.lineTo(i * 70 + 40, 0);
      g.lineTo(i * 70 - 60, 200);
      g.lineTo(i * 70 - 100, 200);
      g.closePath();
      g.fill();
    }
    // o sol: semicírculo ocre com anéis, saindo da borda de baixo
    const sun = (rad: number, col: string) => {
      g.fillStyle = col;
      g.beginPath();
      g.arc(400, 215, rad, Math.PI, Math.PI * 2);
      g.fill();
    };
    sun(120, "#2a1c14");
    sun(108, "#c88a32");
    sun(84, "#e4b050");
    sun(58, "#c88a32");
    sun(34, "#f0d088");
    // raios curtos
    g.strokeStyle = "#e4b050";
    g.lineWidth = 7;
    for (let i = 1; i < 12; i++) {
      const a = Math.PI + (i / 12) * Math.PI;
      g.beginPath();
      g.moveTo(400 + Math.cos(a) * 132, 215 + Math.sin(a) * 132);
      g.lineTo(400 + Math.cos(a) * 160, 215 + Math.sin(a) * 160);
      g.stroke();
    }
    // faixas pretas dos extremos e um filete claro
    g.fillStyle = "#0e1118";
    g.fillRect(0, 0, 54, SHAPE_MM.h);
    g.fillRect(SHAPE_MM.w - 54, 0, 54, SHAPE_MM.h);
    g.fillStyle = "#d8c690";
    g.fillRect(54, 0, 4, SHAPE_MM.h);
    g.fillRect(SHAPE_MM.w - 58, 0, 4, SHAPE_MM.h);
  });
  blotches(g, w, band, r, 8, [10, 14, 22], 1.6, 0.35);
  // arranhões da parede e da rampa: a arte gasta nos extremos (o tail bate no chão)
  run(0, () => {
    for (let i = 0; i < 60; i++) {
      g.strokeStyle = `rgba(214,200,164,${0.1 + r() * 0.25})`;
      g.lineWidth = 0.8 + r() * 1.6;
      const x = r() < 0.5 ? r() * 120 : SHAPE_MM.w - r() * 120;
      const y = r() * SHAPE_MM.h;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + (r() - 0.5) * 60, y + (r() - 0.5) * 24);
      g.stroke();
    }
    // um adesivo descascado (o fundo claro do papel aparece onde saiu)
    g.fillStyle = "rgba(214,204,176,.55)";
    jagged(g, 560, 70, 26, r, 9, 1.4, 0.9);
    g.fill();
    g.fillStyle = "rgba(80,40,24,.55)";
    jagged(g, 566, 74, 14, r, 8);
    g.fill();
  });
  // ---- lixa (faixa do meio): preto fosco com marcas de sola e o mapa riscado em tinta clara
  g.save();
  g.beginPath();
  g.rect(0, band, w, band);
  g.clip();
  g.fillStyle = "#121110";
  g.fillRect(0, band, w, band);
  g.restore();
  blotches(g, w, h, r, 10, [52, 48, 40], 1.8, 0.2);
  run(1, () => {
    // marcas de sola e pó de giz
    for (let i = 0; i < 70; i++) {
      g.fillStyle = `rgba(120,112,98,${0.05 + r() * 0.1})`;
      g.fillRect(r() * SHAPE_MM.w, r() * SHAPE_MM.h, 8 + r() * 26, 2 + r() * 6);
    }
    // o mapa: traço de marcador, duas passadas tremidas por linha
    const ink = "rgba(232,226,204,.92)";
    const wob = (v: number) => v + (r() - 0.5) * 2.4;
    const line = (x0: number, y0: number, x1: number, y1: number, lw = 3.2) => {
      for (let pass = 0; pass < 2; pass++) {
        g.strokeStyle = pass ? "rgba(232,226,204,.55)" : ink;
        g.lineWidth = lw * (pass ? 0.7 : 1);
        g.lineCap = "round";
        g.beginPath();
        g.moveTo(wob(x0), wob(y0));
        const steps = Math.max(2, Math.round(Math.hypot(x1 - x0, y1 - y0) / 24));
        for (let s = 1; s < steps; s++) g.lineTo(wob(x0 + ((x1 - x0) * s) / steps), wob(y0 + ((y1 - y0) * s) / steps));
        g.lineTo(wob(x1), wob(y1));
        g.stroke();
      }
    };
    for (const room of MAP_ROOMS) {
      line(room.x, room.y, room.x + room.w, room.y);
      line(room.x + room.w, room.y, room.x + room.w, room.y + room.h);
      line(room.x + room.w, room.y + room.h, room.x, room.y + room.h);
      line(room.x, room.y + room.h, room.x, room.y);
    }
    // corredores entre os cômodos
    line(310, 115, 330, 115, 2.4);
    line(450, 100, 470, 70, 2.4);
    line(450, 130, 470, 140, 2.4);
    line(620, 140, 640, 145, 2.4);
    // o lago (ondas), uma seta e o X do que importa
    for (let k = 0; k < 3; k++) {
      g.strokeStyle = "rgba(200,214,224,.7)";
      g.lineWidth = 2.2;
      g.beginPath();
      g.moveTo(24, 36 + k * 14);
      for (let x = 24; x < 104; x += 8) g.lineTo(x + 4, 36 + k * 14 + (x % 16 === 8 ? -3 : 3));
      g.stroke();
    }
    line(745, 20, 745, 60, 2.8);
    line(745, 20, 738, 30, 2.8);
    line(745, 20, 752, 30, 2.8);
    line(676, 135, 694, 155, 4.2);
    line(694, 135, 676, 155, 4.2);
    // a circunferência em volta do X, refeita porque o marcador falhou
    g.strokeStyle = "rgba(232,226,204,.7)";
    g.lineWidth = 2.6;
    g.beginPath();
    g.ellipse(685, 145, 24, 20, 0.2, 0.2, Math.PI * 1.9);
    g.stroke();
  });
  // ---- corte: folhas de compensado, claras e uma escura, vistas de lado
  run(2, () => {
    const plies = 7;
    for (let i = 0; i < plies; i++) {
      g.fillStyle = i === 2 || i === 4 ? "#5a3a1e" : i % 2 ? "#cfae7a" : "#dcc08c";
      g.fillRect(0, (i / plies) * SHAPE_MM.h, SHAPE_MM.w, SHAPE_MM.h / plies + 1);
    }
    for (let i = 0; i < 80; i++) {
      g.strokeStyle = `rgba(70,44,20,${0.1 + r() * 0.2})`;
      g.lineWidth = 0.8;
      const y = r() * SHAPE_MM.h;
      g.beginPath();
      g.moveTo(r() * SHAPE_MM.w, y);
      g.lineTo(r() * SHAPE_MM.w, y + (r() - 0.5) * 4);
      g.stroke();
    }
  });
  edgeWear(g, w, h, r, [28, 24, 20], 3, 0.25);
  grain(g, w, h, r, 6);
};
