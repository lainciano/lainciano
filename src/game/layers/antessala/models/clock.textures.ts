import { blotches, edgeWear, grain, jagged, mulberry, type Draw } from "../../../render/paint";
import { CLOCK_ENGRAVING } from "../texts";
import { paintSigil } from "../textures";

/**
 * Texturas do relógio de parede (B11).
 *
 * - Atlas da caixa (256 px, 2 × 2 de 128): a madeira escura envernizada e craquelada, o latão velho (aro, coroamento, fecho),
 *   o preto dos ponteiros e o escuro do fundo da caixa.
 * - Mostrador (256 px, esmalte de ~26 cm: 1 px ≈ 1 mm): marfim envelhecido com craquelê, trilho de minutos, algarismos
 *   romanos, os dois furos de corda VAZIOS (a chave de corda não está aqui), a frase gravada em arco e o sigilo do *memento
 *   mori* abaixo do centro. Os ponteiros (em 3D) cobrem a metade de baixo à direita e à esquerda, a gravura fica livre.
 */
export const CLOCK_ATLAS = { cols: 2, rows: 2 } as const;
export const CLOCK_CELL = { wood: 0, brass: 1, black: 2, inner: 3 } as const;

export const drawClockAtlas: Draw = (g, w) => {
  const r = mulberry(5801);
  const s = w / CLOCK_ATLAS.cols;
  const cell = (i: number, base: string, fn: () => void) => {
    g.save();
    g.translate((i % CLOCK_ATLAS.cols) * s, Math.floor(i / CLOCK_ATLAS.cols) * s);
    g.beginPath();
    g.rect(0, 0, s, s);
    g.clip();
    g.fillStyle = base;
    g.fillRect(0, 0, s, s);
    fn();
    g.restore();
  };
  // madeira escura envernizada: veios em x, craquelê do verniz, quinas gastas
  cell(CLOCK_CELL.wood, "#4c2d15", () => {
    blotches(g, s, s, r, 5, [104, 64, 30], 1.4, 0.4);
    for (let i = 0; i < 46; i++) {
      g.strokeStyle = r() < 0.6 ? `rgba(12,6,2,${0.16 + r() * 0.3})` : `rgba(132,84,44,${0.07 + r() * 0.1})`;
      g.lineWidth = 0.5 + r() * 1.2;
      let y = r() * s;
      g.beginPath();
      g.moveTo(0, y);
      for (let x = 0; x <= s; x += 6) {
        y += (r() - 0.5) * 1.2;
        g.lineTo(x, y + Math.sin(x * 0.05 + i) * 1.4);
      }
      g.stroke();
    }
    for (let i = 0; i < 34; i++) {
      g.strokeStyle = "rgba(170,128,86,.16)";
      g.lineWidth = 0.5;
      const x = r() * s;
      const y = r() * s;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + (r() - 0.5) * 9, y + (r() - 0.5) * 9);
      g.lineTo(x + (r() - 0.5) * 12, y + (r() - 0.5) * 12);
      g.stroke();
    }
    edgeWear(g, s, s, r, [86, 54, 28], 5, 0.5);
  });
  // latão velho: escovado, verdete nos cantos e dedos
  cell(CLOCK_CELL.brass, "#96742f", () => {
    for (let y = 0; y < s; y++) {
      g.fillStyle = r() < 0.5 ? `rgba(246,224,150,${0.05 + r() * 0.12})` : `rgba(56,40,12,${0.06 + r() * 0.12})`;
      g.fillRect(0, y, s, 1);
    }
    blotches(g, s, s, r, 4, [50, 84, 66], 1.6, 0.34);
    blotches(g, s, s, r, 6, [60, 42, 14], 1.5, 0.3);
    edgeWear(g, s, s, r, [60, 44, 18], 6, 0.35);
  });
  // preto dos ponteiros e do fecho: esmalte opaco, riscado
  cell(CLOCK_CELL.black, "#17130f", () => {
    blotches(g, s, s, r, 4, [56, 48, 36], 1.6, 0.3);
    for (let i = 0; i < 40; i++) {
      g.fillStyle = "rgba(120,106,84,.22)";
      g.fillRect(r() * s, r() * s, 1 + r() * 4, 1);
    }
  });
  // o escuro do fundo da caixa: madeira sem verniz, poeira
  cell(CLOCK_CELL.inner, "#120d08", () => {
    blotches(g, s, s, r, 5, [56, 42, 28], 1.7, 0.32);
    for (let i = 0; i < 70; i++) {
      g.fillStyle = "rgba(96,82,62,.2)";
      g.fillRect(r() * s, r() * s, 1 + r() * 3, 1);
    }
  });
  grain(g, w, w, r, 6);
};

/** Mostrador: o disco inteiro (o `CircleGeometry` mapeia o canvas direto: x → direita, y → baixo, o 12 em cima). */
export const CLOCK_DIAL = { radius: 0.131, px: 256 } as const;

const ROMAN = ["XII", "I", "II", "III", "IIII", "V", "VI", "VII", "VIII", "IX", "X", "XI"] as const;

export const drawClockDial: Draw = (g, w, h) => {
  const r = mulberry(5821);
  const c = w / 2;
  const R = c * 0.985;
  // esmalte marfim envelhecido
  g.fillStyle = "#d6cba8";
  g.fillRect(0, 0, w, h);
  blotches(g, w, h, r, 5, [150, 126, 82], 1.4, 0.34);
  blotches(g, w, h, r, 12, [238, 228, 196], 2.2, 0.16);
  // mancha de umidade escorrida do alto à esquerda
  g.fillStyle = "rgba(108,82,44,.2)";
  jagged(g, c - R * 0.46, c - R * 0.5, R * 0.3, r, 13, 1.1, 1.5);
  g.fill();
  // craquelê do esmalte: rede fina de rachaduras saindo do furo de corda da direita
  g.strokeStyle = "rgba(70,56,36,.34)";
  g.lineWidth = 0.6;
  for (let i = 0; i < 26; i++) {
    let x = c + R * 0.43 + (r() - 0.5) * 10;
    let y = c + R * 0.25 + (r() - 0.5) * 10;
    let a = r() * Math.PI * 2;
    g.beginPath();
    g.moveTo(x, y);
    for (let k = 0; k < 6; k++) {
      a += (r() - 0.5) * 1.1;
      x += Math.cos(a) * (5 + r() * 9);
      y += Math.sin(a) * (5 + r() * 9);
      g.lineTo(x, y);
    }
    g.stroke();
  }
  g.save();
  g.translate(c, c);
  // trilho de minutos: dois anéis finos e 60 marcas (as das horas, mais compridas)
  g.strokeStyle = "rgba(26,20,14,.88)";
  g.lineWidth = 1.1;
  for (const rr of [R * 0.94, R * 0.82]) {
    g.beginPath();
    g.arc(0, 0, rr, 0, Math.PI * 2);
    g.stroke();
  }
  for (let m = 0; m < 60; m++) {
    const a = (m / 60) * Math.PI * 2;
    const hour = m % 5 === 0;
    g.lineWidth = hour ? 2 : 0.9;
    g.beginPath();
    g.moveTo(Math.sin(a) * R * 0.94, -Math.cos(a) * R * 0.94);
    g.lineTo(Math.sin(a) * R * (hour ? 0.86 : 0.9), -Math.cos(a) * R * (hour ? 0.86 : 0.9));
    g.stroke();
  }
  // algarismos romanos (o IIII dos relógios, em vez do IV), a tinta falhada em pontos
  g.fillStyle = "rgba(26,20,14,.9)";
  g.font = `bold ${Math.round(R * 0.19)}px "DejaVu Serif", Georgia, "Times New Roman", serif`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  ROMAN.forEach((t, i) => {
    const a = (i / 12) * Math.PI * 2;
    g.save();
    g.translate(Math.sin(a) * R * 0.7, -Math.cos(a) * R * 0.7);
    g.rotate(a);
    g.scale(0.85, 1);
    g.fillText(t, 0, 0);
    g.restore();
  });
  // a frase gravada, em arco no alto (lida da esquerda para a direita), letra espaçada
  const phrase = CLOCK_ENGRAVING.toUpperCase();
  const arcR = R * 0.5;
  const step = 0.17;
  g.font = `bold ${Math.round(R * 0.095)}px "DejaVu Serif", Georgia, serif`;
  g.fillStyle = "rgba(34,26,18,.92)";
  for (let i = 0; i < phrase.length; i++) {
    const a = (i - (phrase.length - 1) / 2) * step;
    g.save();
    g.translate(Math.sin(a) * arcR, -Math.cos(a) * arcR);
    g.rotate(a);
    // gravado: um fio claro embaixo, a tinta no sulco
    g.fillStyle = "rgba(255,248,226,.42)";
    g.fillText(phrase[i], 0.6, 0.9);
    g.fillStyle = "rgba(34,26,18,.92)";
    g.fillText(phrase[i], 0, 0);
    g.restore();
  }
  // o sigilo do memento mori, entre o centro e o VI
  paintSigil(g, "memento-mori", 0, R * 0.34, R * 0.34, "rgba(34,26,18,.9)", { seed: 7011, line: 0.95 });
  // os dois furos de corda (4 e 8 horas), VAZIOS: aro de latão e o escuro de dentro; a chave sumiu
  for (const sign of [-1, 1]) {
    const x = sign * R * 0.5 * Math.sin((2 * Math.PI) / 3);
    const y = R * 0.25;
    g.fillStyle = "#16100a";
    g.beginPath();
    g.arc(x, y, R * 0.056, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = "#8c6c2c";
    g.lineWidth = 2.6;
    g.stroke();
    g.strokeStyle = "rgba(255,238,170,.4)";
    g.lineWidth = 0.8;
    g.beginPath();
    g.arc(x, y, R * 0.056 + 1.4, Math.PI * 1.1, Math.PI * 1.7);
    g.stroke();
    // o canto quadrado do eixo, no fundo do furo
    g.fillStyle = "#0a0704";
    g.fillRect(x - 2.2, y - 2.2, 4.4, 4.4);
  }
  g.restore();
  // o rebaixo do aro escurece a borda do mostrador; o canto de fora some (o disco é redondo)
  const rim = g.createRadialGradient(c, c, R * 0.78, c, c, R * 1.02);
  rim.addColorStop(0, "rgba(40,28,12,0)");
  rim.addColorStop(1, "rgba(40,28,12,.55)");
  g.fillStyle = rim;
  g.fillRect(0, 0, w, h);
  grain(g, w, h, r, 9);
};
