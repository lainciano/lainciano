import type * as THREE from "three";
import type { HdKit } from "../../../render/hdKit";
import type { Maker } from "../../../render/kit";
import { mulberry, type Draw } from "../../../render/paint";

import { RONDAS } from "../texts";
/**
 * O canto do balcão (spec do episódio §2, ficha de gesto do T3): o Vigia passou a noite aqui. O monitor de tubo foi
 * virado para quem chega (a reserva na tela), o cartão ainda está preso no picote da impressora, a campainha foi
 * empurrada para o canto, o livro de rondas ficou aberto na sétima noite com a caneta atravessada, o carimbo tombado,
 * a fruteira com duas maçãs (a terceira falta), a secretária eletrônica piscando. Medidas reais, em metros; cada peça
 * nasce com a base em y = 0 e a frente para +z, e o arranjo a gira e põe no tampo.
 */

type Surf = (key: string, color: number, roughness: number, metalness?: number) => THREE.MeshStandardMaterial;
const surfOf = (kit: HdKit): Surf => (key, color, roughness, metalness = 0) => kit.surface(`hotel:${key}`, { color, roughness, metalness });

/* ------------------------------------------------------------------ telas e papéis pintados */

/**
 * A tela de reservas do sistema do hotel (Windows 98 de recepção): a reserva desta noite. Com `name`, a linha "Nome"
 * mostra o nome que a pessoa escreveu no livro (o Observador, §8: ninguém digitou).
 */
export const reservationDraw = (name: string | null): Draw => (g, w, h) => {
  g.fillStyle = "#0a1a20";
  g.fillRect(0, 0, w, h);
  const k = w / 512;
  g.fillStyle = "#c0c0c0";
  g.fillRect(24 * k, 30 * k, w - 48 * k, h - 70 * k);
  g.fillStyle = "#0a246a";
  g.fillRect(28 * k, 34 * k, w - 56 * k, 26 * k);
  g.fillStyle = "#ffffff";
  g.font = `bold ${15 * k}px Tahoma, Verdana, sans-serif`;
  g.fillText("Grande Hotel das Águas · Reservas", 36 * k, 52 * k);
  g.fillStyle = "#000000";
  g.font = `${17 * k}px Tahoma, Verdana, sans-serif`;
  const rows: [string, string][] = [
    ["Hóspede:", "0451"],
    ["Nome:", name ?? ""],
    ["Quarto:", "12"],
    ["Chegada:", "esta noite"],
    ["Noites:", "1"],
    ["Reservado por:", "o Vigia"],
  ];
  rows.forEach(([a, b], i) => {
    const y = (100 + i * 42) * k;
    g.fillText(a, 44 * k, y);
    g.fillStyle = "#ffffff";
    g.fillRect(210 * k, y - 20 * k, 240 * k, 28 * k);
    g.strokeStyle = "#808080";
    g.strokeRect(210 * k, y - 20 * k, 240 * k, 28 * k);
    g.fillStyle = "#000000";
    g.fillText(b, 218 * k, y);
  });
  g.fillStyle = "#d4d0c8";
  g.fillRect(0, h - 34 * k, w, 34 * k);
  g.fillStyle = "#000";
  g.font = `${13 * k}px Tahoma, sans-serif`;
  g.fillText("Iniciar", 12 * k, h - 12 * k);
  g.fillText("04:44", w - 60 * k, h - 12 * k);
  // linhas de varredura do tubo
  g.fillStyle = "rgba(0,0,0,0.12)";
  for (let y = 0; y < h; y += 3 * k) g.fillRect(0, y, w, 1 * k);
};

export const drawReservation: Draw = reservationDraw(null);

/** Papel de formulário contínuo com o cartão de registro impresso em pontinhos. */
const drawCardForm: Draw = (g, w, h) => {
  g.fillStyle = "#e9e4d6";
  g.fillRect(0, 0, w, h);
  g.fillStyle = "#cdd8cf";
  for (let y = 0; y < h; y += h / 12) g.fillRect(0, y, w, h / 24);
  g.fillStyle = "#3a3a3a";
  g.font = `${w / 22}px "Courier New", monospace`;
  ["GRANDE HOTEL DAS AGUAS", "CARTAO DE REGISTRO", "HOSPEDE ......... 0451", "QUARTO .......... 12", "CHEGADA ......... ESTA NOITE", "ASSINATURA ______________"].forEach((t, i) => g.fillText(t, w * 0.1, h * (0.16 + i * 0.13)));
  g.fillStyle = "#e9e4d6";
  for (let y = h * 0.04; y < h; y += h / 14) {
    g.beginPath();
    g.arc(w * 0.035, y, w * 0.012, 0, Math.PI * 2);
    g.arc(w * 0.965, y, w * 0.012, 0, Math.PI * 2);
    g.fill();
  }
};

/** Livro de rondas aberto na sétima noite: colunas de hora e anotação à mão, a última linha só com a hora. */
const drawLogbook: Draw = (g, w, h) => {
  const r = mulberry(707);
  g.fillStyle = "#e8dfc8";
  g.fillRect(0, 0, w, h);
  g.fillStyle = "rgba(120,90,50,0.15)";
  g.fillRect(w / 2 - 3, 0, 6, h);
  g.strokeStyle = "rgba(60,80,140,0.35)";
  for (let y = h * 0.12; y < h; y += h / 22) {
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(w, y);
    g.stroke();
  }
  g.fillStyle = "#24304a";
  g.font = `italic ${h / 26}px "Segoe Script", "Comic Sans MS", cursive`;
  // a página aberta: a 6ª noite à esquerda e a 7ª à direita, o mesmo texto do livro no leitor (`texts.ts`, RONDAS)
  const six = RONDAS[5].lines;
  const seven = RONDAS[6].lines;
  six.forEach((t, i) => g.fillText(t, 0.04 * w + r() * 3, h * (0.18 + i * 0.2)));
  seven.forEach((t, i) => g.fillText(t, 0.54 * w + r() * 3, h * (0.18 + i * 0.2)));
  g.font = `bold ${h / 20}px Georgia, serif`;
  g.fillText("6ª noite", w * 0.06, h * 0.08);
  g.fillText("7ª noite", w * 0.56, h * 0.08);
};

/* ------------------------------------------------------------------ peças */

export type DeskParts = {
  root: THREE.Group;
  /** A tela (o jogo troca a textura quando o nome é escrito no livro, T5). */
  screen: THREE.Mesh;
  /** O teclado (sentar ao computador abre o menu do jogo, T5f). */
  keyboard: THREE.Group;
  /** O LED da secretária (pisca enquanto houver mensagem). */
  machineLed: THREE.Mesh;
  /** As fitas da secretária (giram quando toca, T5). */
  machineReels: THREE.Object3D[];
  /** O cartão preso no picote da impressora (sai na mão, T5). */
  printerCard: THREE.Mesh;
  bell: THREE.Group;
  logbook: THREE.Group;
};

/** Monta as peças do balcão já no lugar (coordenadas da portaria: tampo em y = 0,996). */
export function buildDesk(m: Maker, kit: HdKit): DeskParts {
  const { T } = m;
  const surf = surfOf(kit);
  const root = new T.Group();
  root.name = "balcao-pecas";
  const TOP = 0.996;
  const put = (obj: THREE.Object3D, x: number, z: number, ry: number, y = TOP) => {
    obj.position.set(x, y, z);
    obj.rotation.y = ry;
    root.add(obj);
    return obj;
  };
  const beige = surf("plastico-bege", 0xc9bea2, 0.55);
  const beigeDark = surf("plastico-bege-escuro", 0x9c927a, 0.6);
  const black = surf("plastico-preto", 0x141414, 0.45);
  const brass = surf("latao", 0xb08a3a, 0.35, 0.9);
  const chrome = surf("cromado", 0xcfcfcf, 0.18, 1);

  // --- monitor de tubo de 15", virado para quem chega (um gesto: ele mostrou a reserva)
  const crt = new T.Group();
  crt.name = "monitor";
  m.box(0.36, 0.33, 0.06, beige, crt, 0, 0.215, 0.155, { chamfer: 0.012 });
  m.box(0.3, 0.27, 0.3, beige, crt, 0, 0.215, -0.02, { chamfer: 0.03 });
  m.box(0.2, 0.18, 0.12, beigeDark, crt, 0, 0.18, -0.21, { chamfer: 0.02 });
  m.box(0.22, 0.03, 0.2, beige, crt, 0, 0.015, 0.02, { chamfer: 0.01 });
  m.box(0.08, 0.04, 0.08, beigeDark, crt, 0, 0.045, 0.02, { chamfer: 0.008 });
  const screenMat = kit.surface("hotel:tela-reserva", { color: 0x000000, emissive: 0xffffff, emissiveIntensity: 0.9, map: null, lit: false });
  screenMat.emissiveMap = kit.paint("hotel:tela-reserva", drawReservation, 512, "color");
  const screen = m.mesh(new T.PlaneGeometry(0.28, 0.21), screenMat, crt, 0, 0.222, 0.1865, { cast: false });
  screen.name = "tela";
  // vidro levemente curvo por cima (o brilho do tubo)
  m.mesh(new T.SphereGeometry(0.6, 16, 12, -0.24, 0.48, Math.PI / 2 - 0.18, 0.36), kit.surface("hotel:vidro-tubo", { color: 0x000000, roughness: 0.05, transparent: true, opacity: 0.12, baked: false }), crt, 0, 0.222, -0.412, { cast: false });
  m.box(0.012, 0.008, 0.004, surf("led-verde", 0x30ff60, 0.4), crt, 0.14, 0.07, 0.186, { cast: false });
  put(crt, 1.1, -0.95, -Math.PI / 2 + 0.38);

  // --- teclado amarelado e mouse de bolinha com o fio
  const kb = new T.Group();
  kb.name = "teclado";
  m.box(0.44, 0.025, 0.16, surf("teclado", 0xc8bc98, 0.6), kb, 0, 0.0125, 0, { chamfer: 0.006 });
  const keyMat = surf("teclas", 0xd8cdab, 0.55);
  const rnd = mulberry(2005);
  for (let row = 0; row < 5; row++)
    for (let col = 0; col < 14; col++) m.box(0.024, 0.008 + rnd() * 0.0015, 0.022, keyMat, kb, -0.19 + col * 0.0275 + (row % 2) * 0.006, 0.029, -0.055 + row * 0.027, { cast: false });
  put(kb, 0.86, -0.92, -Math.PI / 2 + 0.2);
  const mouse = new T.Group();
  m.mesh(new T.SphereGeometry(0.032, 12, 8).scale(0.9, 0.45, 1.3), beige, mouse, 0, 0.012, 0, {});
  put(mouse, 0.8, -0.66, -Math.PI / 2 + 0.5);

  // --- secretária eletrônica de fita (ao lado do monitor), com o telefone de fio em cima
  const machine = new T.Group();
  machine.name = "secretaria";
  m.box(0.2, 0.05, 0.15, black, machine, 0, 0.025, 0, { chamfer: 0.008 });
  m.box(0.12, 0.003, 0.06, surf("janela-fita", 0x1a1d22, 0.1), machine, -0.02, 0.051, -0.025, { cast: false });
  const reelMat = surf("fita-carretel", 0xe0e0e0, 0.5);
  const machineReels = [-0.045, 0.005].map((x) => m.mesh(new T.CylinderGeometry(0.011, 0.011, 0.004, 10), reelMat, machine, x, 0.051, -0.025, { cast: false }));
  for (let i = 0; i < 5; i++) m.box(0.022, 0.006, 0.018, surf("botao-cinza", 0x6a6a6a, 0.5), machine, -0.065 + i * 0.03, 0.053, 0.045, { cast: false });
  const machineLed = m.mesh(new T.SphereGeometry(0.004, 8, 6), kit.surface("hotel:led-mensagem", { color: 0x000000, emissive: 0xff2a10, emissiveIntensity: 2, lit: false }), machine, 0.075, 0.053, -0.05, { cast: false });
  machineLed.name = "led-mensagem";
  put(machine, 1.18, -1.42, -Math.PI / 2 + 0.15);

  // --- impressora matricial na volta do L, com o formulário contínuo e o cartão no picote
  const printer = new T.Group();
  printer.name = "impressora";
  m.box(0.38, 0.1, 0.26, beige, printer, 0, 0.05, 0, { chamfer: 0.012 });
  m.box(0.34, 0.012, 0.1, black, printer, 0, 0.104, -0.05, { chamfer: 0.004 });
  const formMat = kit.surface("hotel:formulario", { color: 0xffffff, roughness: 0.9 });
  formMat.map = kit.paint("hotel:formulario", drawCardForm, 512, "color");
  const printerCard = m.mesh(new T.PlaneGeometry(0.24, 0.16).rotateX(-1.25), formMat, printer, 0, 0.17, -0.1, { cast: true });
  printerCard.name = "cartao-registro";
  put(printer, 1.51, 0.03, -Math.PI / 2);

  // --- campainha de mesa empurrada para o canto do balcão
  const bell = new T.Group();
  bell.name = "campainha";
  m.mesh(new T.CylinderGeometry(0.045, 0.05, 0.012, 24), surf("base-preta", 0x1c1a18, 0.4), bell, 0, 0.006, 0, {});
  m.mesh(new T.SphereGeometry(0.042, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), chrome, bell, 0, 0.012, 0, {});
  m.mesh(new T.CylinderGeometry(0.004, 0.004, 0.018, 8), chrome, bell, 0, 0.058, 0, {});
  m.mesh(new T.SphereGeometry(0.008, 10, 8), chrome, bell, 0, 0.068, 0, {});
  put(bell, 0.74, 0.18, 0.3);

  // --- livro de rondas aberto, com a caneta atravessada
  const logbook = new T.Group();
  logbook.name = "livro-rondas";
  const cover = surf("capa-rondas", 0x2b3a2a, 0.7);
  m.box(0.42, 0.012, 0.3, cover, logbook, 0, 0.006, 0, { chamfer: 0.003 });
  const pageMat = kit.surface("hotel:paginas-rondas", { color: 0xffffff, roughness: 0.92 });
  pageMat.map = kit.paint("hotel:paginas-rondas", drawLogbook, 512, "color");
  m.box(0.4, 0.008, 0.28, pageMat, logbook, 0, 0.016, 0, { chamfer: 0.002 });
  const pen = m.mesh(new T.CylinderGeometry(0.0045, 0.004, 0.14, 10).rotateZ(Math.PI / 2), surf("caneta-azul", 0x1d3a8a, 0.4), logbook, 0.03, 0.025, 0.02, {});
  pen.rotation.y = 0.6;
  put(logbook, 1.18, -0.42, -Math.PI / 2 + 0.12);

  // --- carimbo tombado e a almofada aberta
  const stamp = new T.Group();
  m.mesh(new T.CylinderGeometry(0.016, 0.02, 0.07, 12).rotateZ(Math.PI / 2 - 0.05), surf("cabo-madeira", 0x5b3a1e, 0.6), stamp, 0, 0.02, 0, {});
  m.box(0.05, 0.02, 0.035, black, stamp, 0.05, 0.016, 0, { chamfer: 0.003 });
  m.box(0.1, 0.012, 0.07, surf("almofada-lata", 0x3a3f44, 0.4, 0.6), stamp, -0.02, 0.006, 0.08, { chamfer: 0.003 });
  m.box(0.088, 0.003, 0.058, surf("almofada-tinta", 0x1a1f40, 0.9), stamp, -0.02, 0.0135, 0.08, { cast: false });
  put(stamp, 1.22, 0.1, 0.9);

  // --- fruteira de três lugares com duas maçãs (falta uma: ele levou)
  const fruit = new T.Group();
  fruit.name = "fruteira";
  m.mesh(new T.CylinderGeometry(0.11, 0.07, 0.045, 24, 1, true), brass, fruit, 0, 0.0225, 0, {});
  m.mesh(new T.CylinderGeometry(0.07, 0.07, 0.004, 24), brass, fruit, 0, 0.002, 0, {});
  const apple = surf("maca", 0x8a1a12, 0.45);
  for (const [x, z] of [[0.035, 0.02], [-0.04, 0.025]] as const) {
    const a = m.mesh(new T.SphereGeometry(0.036, 16, 12).scale(1, 0.9, 1), apple, fruit, x, 0.05, z, {});
    a.rotation.set(0.3, x * 20, 0.2);
  }
  put(fruit, 1.52, -0.25, 0);

  return { root, screen, keyboard: kb, machineLed, machineReels, printerCard, bell, logbook };
}
