import type * as THREE from "three";
import type { HdKit } from "../../../render/hdKit";
import type { Maker } from "../../../render/kit";
import { mulberry, type Draw } from "../../../render/paint";
import { ROOM } from "../../antessala/places";
import { KEY_BOARD } from "../places";

/**
 * Peças de parede da portaria (T3): o quadro de chaves atrás do balcão e o relógio alto na parede norte. São o coração
 * das deduções do episódio (spec §5.1 e §5.2): o gancho 12 é o único limpo e vazio; a mestra tem um cartão no lugar da
 * chave; o relógio parou em 04:44 com os pesos no alto e o pêndulo fora do prumo, porque a chave do quarto 12 está
 * pendurada nele. A portinhola tem vidro jateado na frente (só se vê um vulto) e vidro liso do lado (a sombra da chave
 * aparece com a lanterna).
 */

const TAU = Math.PI * 2;
export const CLOCK_TALL = { x: -1.0, z: ROOM.minZ + 0.2, w: 0.5, d: 0.34, h: 2.2 } as const;
/** 04:44 em ângulos de ponteiro (horário, a partir das 12). */
export const STOPPED = { hour: ((4 + 44 / 60) / 12) * TAU, minute: (44 / 60) * TAU } as const;

/** Mostrador: creme gasto, algarismos romanos, o nome do hotel, rachadura fina. */
/** Sujeira do vidro da caixa do relógio: poeira e escorridos (multiplica a cor do vidro; claro = limpo). */
const drawGlassDirt: Draw = (g, w, h) => {
  g.fillStyle = "#e8e8e8";
  g.fillRect(0, 0, w, h);
  let seed = 77;
  const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 70; i++) {
    const x = r() * w;
    const len = h * (0.1 + r() * 0.4);
    const grd = g.createLinearGradient(x, r() * h * 0.4, x, r() * h * 0.4 + len);
    grd.addColorStop(0, "rgba(40,36,30,0.28)");
    grd.addColorStop(1, "rgba(40,36,30,0)");
    g.fillStyle = grd;
    g.fillRect(x, 0, 1 + r() * 3, h);
  }
  for (let i = 0; i < 120; i++) {
    g.fillStyle = `rgba(50,44,34,${0.05 + r() * 0.12})`;
    g.beginPath();
    g.ellipse(r() * w, r() * h, 6 + r() * 30, 4 + r() * 20, 0, 0, TAU);
    g.fill();
  }
};

const drawDial: Draw = (g, w, h) => {
  const c = w / 2;
  g.fillStyle = "#e6dcc2";
  g.fillRect(0, 0, w, h);
  const grd = g.createRadialGradient(c, c, w * 0.1, c, c, w * 0.5);
  grd.addColorStop(0, "rgba(0,0,0,0)");
  grd.addColorStop(1, "rgba(90,70,40,0.35)");
  g.fillStyle = grd;
  g.fillRect(0, 0, w, h);
  g.strokeStyle = "#2a2118";
  g.lineWidth = w * 0.006;
  g.beginPath();
  g.arc(c, c, w * 0.46, 0, TAU);
  g.stroke();
  g.fillStyle = "#2a2118";
  g.font = `${w * 0.075}px Georgia, serif`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  const roman = ["XII", "I", "II", "III", "IIII", "V", "VI", "VII", "VIII", "IX", "X", "XI"];
  roman.forEach((t, i) => {
    const a = (i / 12) * TAU;
    g.fillText(t, c + Math.sin(a) * w * 0.37, c - Math.cos(a) * w * 0.37);
  });
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * TAU;
    const r0 = i % 5 ? 0.44 : 0.42;
    g.beginPath();
    g.moveTo(c + Math.sin(a) * w * r0, c - Math.cos(a) * w * r0);
    g.lineTo(c + Math.sin(a) * w * 0.455, c - Math.cos(a) * w * 0.455);
    g.stroke();
  }
  g.font = `${w * 0.04}px Georgia, serif`;
  g.fillText("GRANDE HOTEL DAS ÁGUAS", c, c + w * 0.17);
  g.strokeStyle = "rgba(40,30,20,0.4)";
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(c + w * 0.1, c - w * 0.3);
  g.lineTo(c + w * 0.18, c - w * 0.05);
  g.lineTo(c + w * 0.15, c + w * 0.08);
  g.stroke();
};

/**
 * Onde fica cada gancho do quadro (u, v na face, 0..1 a partir do alto à esquerda) e se tem chave. O 12 é o único vazio:
 * a chave dele está no pêndulo do relógio (achado do dono, 06/12: não pode haver outra chave 12 no quadro). O número de
 * cada gancho fica À ESQUERDA dele, na altura do gancho (as chaves penduradas descem e cobriam o número da fileira de
 * baixo: a chave 6 parecia ser a "12"); cada chave também leva o número na etiqueta.
 */
export const KEY_HOOKS: readonly { n: number; u: number; v: number; key: boolean; label: readonly [number, number] }[] = Array.from({ length: 18 }, (_, i) => {
  const n = i + 1;
  const row = Math.floor(i / 6);
  const col = i % 6;
  const u = ((col + 0.5) / 6) * 0.82 + 0.06;
  const v = 0.2 + row * 0.3;
  return { n, u, v, key: n !== 12, label: [u - 0.055, v + 0.012] as const };
});
/** O gancho da mestra (sem chave: o cartão no lugar dela). */
const MASTER_HOOK = { u: 0.93, v: 0.2 } as const;

/** Madeira do quadro de chaves: pó em toda parte, menos onde as mãos pegam; no 12, a marca limpa da chave que saiu. */
function drawKeyBoard(): Draw {
  return (g, w, h) => {
    const r = mulberry(1212);
    g.fillStyle = "#5a3a22";
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 60; i++) {
      g.fillStyle = `rgba(${r() < 0.5 ? "30,18,10" : "120,80,50"},${0.08 + r() * 0.1})`;
      g.fillRect(0, r() * h, w, 1 + r() * 3);
    }
    // moldura em baixo-relevo pintada e o pó por cima
    g.strokeStyle = "rgba(20,12,6,0.55)";
    g.lineWidth = w * 0.006;
    g.strokeRect(w * 0.015, h * 0.02, w * 0.97, h * 0.96);
    g.fillStyle = "rgba(190,180,160,0.22)";
    g.fillRect(0, 0, w, h);
    // o pó assenta menos onde as mãos pegam as chaves (manchas mais escuras sob cada gancho com chave)
    for (const k of KEY_HOOKS) {
      if (!k.key) continue;
      g.fillStyle = `rgba(90,58,34,${0.25 + r() * 0.2})`;
      g.beginPath();
      g.ellipse(k.u * w, (k.v + 0.08) * h, w * 0.025, h * 0.08, 0, 0, TAU);
      g.fill();
    }
    // o 12: a silhueta limpa da chave (argola, haste, etiqueta) no pó em volta: saiu há pouco
    const h12 = KEY_HOOKS[11];
    g.fillStyle = "#5a3a22";
    g.beginPath();
    g.ellipse(h12.u * w, (h12.v + 0.03) * h, w * 0.022, h * 0.03, 0, 0, TAU);
    g.ellipse(h12.u * w, (h12.v + 0.085) * h, w * 0.04, h * 0.07, 0, 0, TAU);
    g.fill();
    g.fillRect(h12.u * w - w * 0.005, (h12.v + 0.03) * h, w * 0.01, h * 0.15);
    // números: placas de latão gastas ao lado de cada gancho
    g.textAlign = "center";
    g.textBaseline = "middle";
    const plate = (text: string, u: number, v: number, pw: number) => {
      g.fillStyle = "rgba(150,118,60,0.9)";
      g.fillRect((u - pw / 2) * w, (v - 0.035) * h, pw * w, 0.07 * h);
      g.strokeStyle = "rgba(40,26,10,0.6)";
      g.lineWidth = 1;
      g.strokeRect((u - pw / 2) * w, (v - 0.035) * h, pw * w, 0.07 * h);
      g.fillStyle = "#24170c";
      g.fillText(text, u * w, v * h + 1);
    };
    g.font = `bold ${h * 0.05}px Georgia, serif`;
    for (const k of KEY_HOOKS) plate(String(k.n), k.label[0], k.label[1], 0.05);
    g.font = `bold ${h * 0.034}px Georgia, serif`;
    plate("MESTRA", MASTER_HOOK.u - 0.002, MASTER_HOOK.v - 0.09, 0.085);
  };
}

/** Etiquetas das chaves: um atlas 6 × 3 com os números de 1 a 18, latão com o número gravado em preto. */
const drawTagAtlas: Draw = (g, w, h) => {
  const cw = w / 6;
  const ch = h / 3;
  g.fillStyle = "#a8853f";
  g.fillRect(0, 0, w, h);
  const r = mulberry(4512);
  for (let i = 0; i < 400; i++) {
    g.fillStyle = r() < 0.5 ? "rgba(60,40,10,0.18)" : "rgba(240,210,140,0.15)";
    g.fillRect(r() * w, r() * h, 2, 1);
  }
  g.fillStyle = "#1b1206";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = `bold ${ch * 0.42}px Georgia, serif`;
  for (let n = 1; n <= 18; n++) {
    const col = (n - 1) % 6;
    const row = Math.floor((n - 1) / 6);
    g.fillText(String(n), (col + 0.5) * cw, (row + 0.52) * ch);
  }
};

/** UV da célula do número `n` no atlas das etiquetas (o v do three cresce para cima). */
export function tagCell(n: number): { u0: number; v0: number; u1: number; v1: number } {
  const col = (n - 1) % 6;
  const row = Math.floor((n - 1) / 6);
  return { u0: col / 6, u1: (col + 1) / 6, v0: 1 - (row + 1) / 3, v1: 1 - row / 3 };
}

/** Cartão no gancho da mestra, à mão: "fica com o Vigia". */
const drawMasterCard: Draw = (g, w, h) => {
  g.fillStyle = "#efe6cf";
  g.fillRect(0, 0, w, h);
  g.fillStyle = "#1f2a44";
  g.font = `italic ${h * 0.28}px "Segoe Script", "Comic Sans MS", cursive`;
  g.textAlign = "center";
  g.fillText("fica com", w / 2, h * 0.42);
  g.fillText("o Vigia", w / 2, h * 0.8);
};

export type KeyBoardParts = { root: THREE.Group; hook12: THREE.Object3D; masterCard: THREE.Mesh };
export type TallClockParts = {
  root: THREE.Group;
  /** Pivô do pêndulo (gira em z: parado fora do prumo; solto, balança). */
  pendulum: THREE.Group;
  /** A chave 12 pendurada na haste do pêndulo. */
  key12: THREE.Group;
  /** Portinhola do pêndulo (dobradiça à esquerda; abre em y). */
  door: THREE.Group;
  hourHand: THREE.Object3D;
  minuteHand: THREE.Object3D;
  /** Os dois pesos (descem quando o relógio anda). */
  weights: THREE.Object3D[];
};

/** Uma chave antiga de quarto com a etiqueta oval de latão (o número pintado). Base no topo da argola. */
export function buildRoomKey(m: Maker, kit: HdKit, label: string): THREE.Group {
  const { T } = m;
  const brass = kit.surface("hotel:latao-chave", { color: 0xb08a3a, roughness: 0.32, metalness: 0.9 });
  const k = new T.Group();
  k.name = `chave-${label}`;
  m.mesh(new T.TorusGeometry(0.012, 0.0025, 6, 14), brass, k, 0, -0.014, 0, {});
  m.mesh(new T.CylinderGeometry(0.0025, 0.0025, 0.06, 6), brass, k, 0, -0.056, 0, {});
  m.box(0.006, 0.012, 0.003, brass, k, 0.004, -0.08, 0, {});
  const tag = m.mesh(new T.CylinderGeometry(0.022, 0.022, 0.003, 18).rotateX(Math.PI / 2).scale(1, 1.5, 1), brass, k, 0, -0.04, 0.006, {});
  tag.name = `etiqueta-${label}`;
  const n = Number(label);
  if (n >= 1 && n <= 18) {
    // o número gravado na frente da etiqueta (atlas compartilhado: um material só para todas as chaves)
    const face = new T.CircleGeometry(0.02, 18);
    const c = tagCell(n);
    const uv = face.getAttribute("uv");
    for (let i = 0; i < uv.count; i++) uv.setXY(i, c.u0 + uv.getX(i) * (c.u1 - c.u0), c.v0 + uv.getY(i) * (c.v1 - c.v0));
    face.scale(1, 1.5, 1);
    const ink = kit.surface("hotel:etiquetas-chaves", { roughness: 0.4, metalness: 0.7 });
    ink.map = kit.paint("hotel:etiquetas-chaves", drawTagAtlas, 512, "color");
    m.mesh(face, ink, k, 0, -0.04, 0.0078, { cast: false });
  }
  return k;
}

export function buildKeyBoard(m: Maker, kit: HdKit): KeyBoardParts {
  const { T } = m;
  const root = new T.Group();
  root.name = "quadro-chaves";
  const W = KEY_BOARD.w;
  const H = KEY_BOARD.h;
  const boardMat = kit.surface("hotel:quadro-chaves", { roughness: 0.7 });
  boardMat.map = kit.paint("hotel:quadro-chaves", drawKeyBoard(), 1024, "color");
  m.box(W, H, 0.02, boardMat, root, 0, 0, 0.01, { chamfer: 0.004, uv: { mode: "face" } });
  const brass = kit.surface("hotel:latao-gancho", { color: 0x9a7a3a, roughness: 0.35, metalness: 0.9 });
  let hook12: THREE.Object3D = root;
  const rnd = mulberry(1213);
  for (const { n, u, v, key: hasKey } of KEY_HOOKS) {
    const x = (u - 0.5) * W;
    const y = (0.5 - v) * H;
    const hook = m.mesh(new T.CylinderGeometry(0.0022, 0.0022, 0.03, 6).rotateX(Math.PI / 2), brass, root, x, y, 0.035, {});
    if (!hasKey) {
      hook12 = hook;
      continue;
    }
    // quase todas as chaves no lugar, algumas tortas: hotel fechado há anos
    const key = buildRoomKey(m, kit, String(n));
    key.position.set(x, y, 0.045);
    key.rotation.z = (rnd() - 0.5) * 0.2;
    root.add(key);
  }
  // a mestra: no lugar da chave, um cartão à mão
  const mx = (MASTER_HOOK.u - 0.5) * W;
  const my = (0.5 - MASTER_HOOK.v) * H;
  m.mesh(new T.CylinderGeometry(0.0022, 0.0022, 0.03, 6).rotateX(Math.PI / 2), brass, root, mx, my, 0.035, {});
  const cardMat = kit.surface("hotel:cartao-mestra", { roughness: 0.9 });
  cardMat.map = kit.paint("hotel:cartao-mestra", drawMasterCard, 256, "color");
  const masterCard = m.mesh(new T.PlaneGeometry(0.07, 0.045), cardMat, root, mx, my - 0.03, 0.042, {});
  masterCard.rotation.z = 0.08;
  masterCard.name = "cartao-mestra";
  root.position.set(KEY_BOARD.wallX - 0.011, KEY_BOARD.y, KEY_BOARD.z);
  root.rotation.y = -Math.PI / 2;
  return { root, hook12, masterCard };
}

export function buildTallClock(m: Maker, kit: HdKit): TallClockParts {
  const { T } = m;
  const { w, d, h } = CLOCK_TALL;
  const root = new T.Group();
  root.name = "relogio-alto";
  const wood = kit.surface("hotel:relogio-madeira", { color: 0x3a2112, roughness: 0.45 });
  const woodDark = kit.surface("hotel:relogio-madeira-escura", { color: 0x24140a, roughness: 0.5 });
  const brass = kit.surface("hotel:relogio-latao", { color: 0xb8923e, roughness: 0.28, metalness: 0.95 });
  const frosted = kit.surface("hotel:vidro-jateado", { color: 0x7d8488, roughness: 0.55, transparent: true, opacity: 0.35, baked: false });
  frosted.map = kit.paint("hotel:vidro-jateado", drawGlassDirt, 256, "color");
  const clear = kit.surface("hotel:vidro-liso", { color: 0x000000, roughness: 0.03, transparent: true, opacity: 0.12, baked: false });
  // base, tronco e capitel
  m.box(w, 0.42, d, wood, root, 0, 0.21, 0, { chamfer: 0.01 });
  m.box(w + 0.04, 0.04, d + 0.03, woodDark, root, 0, 0.44, 0, { chamfer: 0.008 });
  const trunkH = 1.2;
  const trunkY = 0.46 + trunkH / 2;
  // tronco oco: laterais, fundo e a moldura da frente
  for (const s of [-1, 1]) m.box(0.025, trunkH, d - 0.04, wood, root, s * (w / 2 - 0.05), trunkY, -0.01, { chamfer: 0.004 });
  m.box(w - 0.1, trunkH, 0.015, woodDark, root, 0, trunkY, -d / 2 + 0.03, {});
  // vidro lateral liso (o direito, para quem vem do balcão)
  m.mesh(new T.PlaneGeometry(d - 0.12, trunkH - 0.2).rotateY(Math.PI / 2), clear, root, w / 2 - 0.036, trunkY, -0.01, { cast: false });
  m.box(w + 0.04, 0.04, d + 0.03, woodDark, root, 0, 0.46 + trunkH + 0.02, 0, { chamfer: 0.008 });
  // capitel com o mostrador
  const hoodY = 0.46 + trunkH + 0.04;
  const hoodH = h - hoodY - 0.06;
  m.box(w, hoodH, d, wood, root, 0, hoodY + hoodH / 2, 0, { chamfer: 0.012 });
  m.box(w + 0.08, 0.06, d + 0.06, woodDark, root, 0, h - 0.03, 0, { chamfer: 0.012 });
  const dialMat = kit.surface("hotel:mostrador", { roughness: 0.6 });
  dialMat.map = kit.paint("hotel:mostrador", drawDial, 512, "color");
  const dialY = hoodY + hoodH / 2;
  m.mesh(new T.CircleGeometry(0.17, 40), dialMat, root, 0, dialY, d / 2 + 0.002, { cast: false });
  m.mesh(new T.TorusGeometry(0.175, 0.008, 6, 40), brass, root, 0, dialY, d / 2 + 0.004, {});
  const hand = (len: number, width: number) => {
    const g = new T.Group();
    m.box(width, len, 0.002, kit.surface("hotel:ponteiro", { color: 0x111111, roughness: 0.4, metalness: 0.5 }), g, 0, len / 2 - 0.015, 0, { cast: false });
    g.position.set(0, dialY, d / 2 + 0.008);
    root.add(g);
    return g;
  };
  const hourHand = hand(0.1, 0.012);
  hourHand.rotation.z = -STOPPED.hour;
  const minuteHand = hand(0.145, 0.008);
  minuteHand.position.z += 0.003;
  minuteHand.rotation.z = -STOPPED.minute;
  // pesos no alto (o relógio tem corda: parou por outra razão)
  const weights = [-0.08, 0.08].map((x) => {
    const wgt = new T.Group();
    m.mesh(new T.CylinderGeometry(0.03, 0.03, 0.22, 16), brass, wgt, 0, 0, 0, {});
    m.mesh(new T.CylinderGeometry(0.001, 0.001, 0.12, 4), brass, wgt, 0, 0.17, 0, { cast: false });
    wgt.position.set(x, 0.46 + trunkH - 0.2, -0.05);
    root.add(wgt);
    return wgt;
  });
  // pêndulo: pivô no alto do tronco; parado 6° fora do prumo, com a chave 12 pendurada na haste
  const pendulum = new T.Group();
  pendulum.name = "pendulo";
  pendulum.position.set(0, 0.46 + trunkH - 0.04, 0.02);
  root.add(pendulum);
  m.box(0.012, 0.85, 0.004, brass, pendulum, 0, -0.425, 0, {});
  m.mesh(new T.CylinderGeometry(0.075, 0.075, 0.012, 32).rotateX(Math.PI / 2), brass, pendulum, 0, -0.88, 0, {});
  const key12 = buildRoomKey(m, kit, "12");
  key12.position.set(0.006, -0.42, 0.012);
  key12.rotation.z = 0.25;
  pendulum.add(key12);
  pendulum.rotation.z = (6 * Math.PI) / 180;
  // portinhola: moldura com vidro jateado, dobradiça do lado esquerdo
  const door = new T.Group();
  door.name = "portinhola";
  door.position.set(-w / 2 + 0.04, trunkY, d / 2 - 0.01);
  root.add(door);
  const dw = w - 0.08;
  for (const s of [0, 1]) m.box(0.03, trunkH - 0.04, 0.02, wood, door, s * (dw - 0.03) + 0.015, 0, 0, { chamfer: 0.004 });
  for (const s of [-1, 1]) m.box(dw, 0.03, 0.02, wood, door, dw / 2, s * (trunkH / 2 - 0.035), 0, { chamfer: 0.004 });
  m.mesh(new T.PlaneGeometry(dw - 0.06, trunkH - 0.1), frosted, door, dw / 2, 0, 0.002, { cast: false });
  m.mesh(new T.SphereGeometry(0.008, 8, 6), brass, door, dw - 0.03, 0, 0.016, {});
  root.position.set(CLOCK_TALL.x, 0, CLOCK_TALL.z + d / 2);
  return { root, pendulum, key12, door, hourHand, minuteHand, weights };
}
