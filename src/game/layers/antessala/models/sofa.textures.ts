import { blotches, grain, jagged, mulberry, type Draw } from "../../../render/paint";

/**
 * Texturas do sofá (B12), até 256 px, desenhadas uma vez. O courino é o do prédio (marrom, rachado, gasto onde se senta); a
 * manta é do lainciano (quente: ocre, ferrugem, creme e musgo, em quadrados de crochê).
 */

/** Courino marrom craquelado: poros miúdos, rachaduras escuras com borda clara, lustro gasto onde a pele roça. Telha de 0,8 m. */
export const drawLeather: Draw = (g, w, h) => {
  const r = mulberry(7101);
  g.fillStyle = "#4f301c";
  g.fillRect(0, 0, w, h);
  blotches(g, w, h, r, 5, [38, 20, 10], 1.5, 0.4);
  blotches(g, w, h, r, 11, [168, 112, 66], 2.2, 0.2);
  // poros: pontinhos escuros, mais densos em volta das rachaduras
  for (let i = 0; i < 900; i++) {
    g.fillStyle = r() < 0.7 ? "rgba(30,15,7,.22)" : "rgba(190,134,84,.14)";
    g.fillRect(r() * w, r() * h, 1, 1);
  }
  // pele gasta: placas mais claras e foscas
  for (let i = 0; i < 7; i++) {
    g.fillStyle = `rgba(190,134,84,${0.1 + r() * 0.1})`;
    jagged(g, r() * w, r() * h, 14 + r() * 22, r, 9, 1 + r() * 0.8, 0.7 + r() * 0.5);
    g.fill();
  }
  // rachaduras: caminhos tortos que se ramificam; cada uma com a borda clara do lado (a pele que levantou)
  const crack = (x: number, y: number, a: number, len: number, depth: number, rc: () => number) => {
    g.beginPath();
    g.moveTo(x, y);
    let cx = x;
    let cy = y;
    for (let k = 0; k < len; k++) {
      a += (rc() - 0.5) * 0.7;
      cx += Math.cos(a) * 3;
      cy += Math.sin(a) * 3;
      g.lineTo(cx, cy);
      if (depth > 0 && rc() < 0.07) crack(cx, cy, a + (rc() < 0.5 ? 1 : -1) * (0.6 + rc() * 0.6), 3 + Math.floor(rc() * 6), depth - 1, rc);
    }
    g.stroke();
  };
  for (let i = 0; i < 40; i++) {
    const x = r() * w;
    const y = r() * h;
    const a = r() * Math.PI * 2;
    const len = 8 + Math.floor(r() * 16);
    const seed = 9000 + i * 17;
    // a mesma rachadura duas vezes: a borda clara da pele levantada (deslocada 1 px) e o fundo escuro
    g.strokeStyle = "rgba(204,150,100,.22)";
    g.lineWidth = 2.2;
    crack(x + 1, y + 1, a, len, 2, mulberry(seed));
    g.strokeStyle = `rgba(10,4,1,${0.7 + r() * 0.25})`;
    g.lineWidth = 1.2;
    crack(x, y, a, len, 2, mulberry(seed));
  }
  // arranhões compridos
  for (let i = 0; i < 12; i++) {
    g.strokeStyle = `rgba(216,168,120,${0.12 + r() * 0.16})`;
    g.lineWidth = 0.7;
    const x = r() * w;
    const y = r() * h;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + (r() - 0.5) * 60, y + (r() - 0.5) * 20);
    g.stroke();
  }
  grain(g, w, h, r, 9);
};

/** Medidas da manta em metros (o desenho é em metros: o quadrado sai quadrado depois de esticado). */
export const BLANKET = { w: 0.66, len: 1.5, square: 0.11, scallop: 0.026 } as const;

/** Paleta dos quadradinhos (de fora para dentro de cada um, sorteada por quadrado): quente e pessoal. */
const YARN = ["#c58d34", "#9a4a22", "#d9c79a", "#6c6a34", "#5a2e1c", "#b86a2a"] as const;

/**
 * Manta de crochê: quadrados de vovó (4 voltas de cores de lã, o miolo claro), a junta escura entre eles, a trama de pontos
 * e a borda de conchinhas (o alfa recorta a franja de pontos nas 4 pontas: `alphaTest`). u corre pela largura, v pelo
 * comprimento (v = 0 no topo do encosto, 1 na ponta que cai pela frente do sofá).
 */
export const drawCrochet: Draw = (g, w, h) => {
  const r = mulberry(7201);
  const { w: W, len: L, square: S, scallop } = BLANKET;
  g.clearRect(0, 0, w, h);
  g.save();
  g.scale(w / W, h / L);
  const cols = Math.round(W / S);
  const rows = Math.round(L / S);
  const cw = W / cols;
  const ch = L / rows;
  g.fillStyle = "#3a2216";
  g.fillRect(0, 0, W, L);
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const x = i * cw;
      const y = j * ch;
      // quatro voltas: cada volta é um anel quadrado; as cores andam pela paleta a partir de uma sorteada
      const start = Math.floor(r() * YARN.length);
      for (let ring = 0; ring < 4; ring++) {
        const inset = (ring * cw) / 8 + 0.004;
        g.fillStyle = YARN[(start + ring * (1 + (i + j) % 2)) % YARN.length];
        g.fillRect(x + inset, y + inset, cw - inset * 2, ch - inset * 2 * (ch / cw));
      }
      g.fillStyle = r() < 0.5 ? "#e6d8b0" : "#d9c79a";
      g.fillRect(x + cw * 0.36, y + ch * 0.36, cw * 0.28, ch * 0.28);
      // a quina de cada volta: quatro leques de pontos altos (cantos mais escuros)
      g.fillStyle = "rgba(36,20,10,.4)";
      for (const [cx, cy] of [[0.12, 0.12], [0.88, 0.12], [0.12, 0.88], [0.88, 0.88]] as const) g.fillRect(x + cw * cx - 0.004, y + ch * cy - 0.004, 0.008, 0.008);
    }
  }
  g.restore();
  // pontos: fileiras de "v" curtos em tinta escura e clara, na direção do ponto
  for (let y = 0; y < h; y += 3) {
    for (let x = 0; x < w; x += 3) {
      const t = r();
      g.fillStyle = t < 0.4 ? "rgba(30,16,8,.28)" : t < 0.7 ? "rgba(255,236,196,.12)" : "rgba(0,0,0,0)";
      g.fillRect(x, y + (x % 6 === 0 ? 1 : 0), 2, 1);
    }
  }
  blotches(g, w, h, r, 6, [24, 12, 6], 1.7, 0.22);
  // conchinhas: apaga o que passa da curva em volta das 4 pontas (círculos entre os bicos); a borda fica no desenho de baixo
  g.save();
  g.scale(w / W, h / L);
  g.globalCompositeOperation = "destination-out";
  g.fillStyle = "#000";
  const rad = scallop * 0.55;
  const nx = Math.round(W / scallop);
  const ny = Math.round(L / scallop);
  for (let i = 0; i < nx; i++) {
    const x = ((i + 0.5) / nx) * W;
    for (const y of [-rad * 0.35, L + rad * 0.35]) {
      g.beginPath();
      g.arc(x, y, rad, 0, Math.PI * 2);
      g.fill();
    }
  }
  for (let j = 0; j < ny; j++) {
    const y = ((j + 0.5) / ny) * L;
    for (const x of [-rad * 0.35, W + rad * 0.35]) {
      g.beginPath();
      g.arc(x, y, rad, 0, Math.PI * 2);
      g.fill();
    }
  }
  g.restore();
  // e o cordão da borda: um filete escuro por dentro das conchinhas
  g.save();
  g.scale(w / W, h / L);
  g.globalCompositeOperation = "source-atop";
  g.strokeStyle = "rgba(48,26,14,.7)";
  g.lineWidth = 0.007;
  g.strokeRect(0.012, 0.012, W - 0.024, L - 0.024);
  g.restore();
};
