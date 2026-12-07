import type * as THREE from "three";
import { uvByRadius, type CopaTools, type V3 } from "./copa.kit";
import { drawFridgeBadge, drawOvenGlass } from "./copa.textures";

/**
 * Os móveis da copa (F3, 06/12). Cada um nasce com a base em y = 0, centrado em x, a frente para +z; medidas reais em
 * metros. Ferragem modelada (dobradiça, puxador de latão torneado, perfil de alumínio), espessura real nas portas e
 * no tampo, desgaste onde a mão passa (na textura da tinta e do esmalte).
 */

/** Puxador de latão torneado (botão de gaveta e de porta), com a base e o parafuso. */
export function brassKnob(t: CopaTools, parent: THREE.Object3D, x: number, y: number, z: number): THREE.Mesh {
  return t.lathe(
    [
      [0, 0],
      [0.012, 0],
      [0.013, 0.002],
      [0.006, 0.006],
      [0.0055, 0.012],
      [0.011, 0.017],
      [0.0125, 0.022],
      [0.011, 0.026],
      [0, 0.0275],
    ],
    32,
    t.mats.brass,
    parent,
    x,
    y,
    z,
    { rx: Math.PI / 2 },
  );
}

/**
 * Folha de porta de almofada: a chapa de 18 mm e a moldura de quatro réguas de 55 mm, 10 mm acima da almofada, com o
 * canto arredondado que pega luz (como as portas do balcão da prova). `cx` é o centro da folha no grupo da dobradiça.
 */
export function panelDoorLeaf(t: CopaTools, parent: THREE.Object3D, w: number, h: number, cx: number): void {
  const { mats } = t;
  const rail = 0.055;
  t.rbox(w, h, 0.018, 0.004, mats.cabinet, parent, cx, 0, 0, { maxCell: 0.12 });
  for (const s of [-1, 1]) {
    t.rbox(w, rail, 0.012, 0.005, mats.cabinet, parent, cx, s * (h / 2 - rail / 2), 0.012, { maxCell: 0.2 });
    t.rbox(rail, h - 2 * rail + 0.004, 0.012, 0.005, mats.cabinet, parent, cx + s * (w / 2 - rail / 2), 0, 0.012, { maxCell: 0.2 });
  }
}

/* ------------------------------------------------------------------ balcão de pia */

export type SinkCounterParts = { root: THREE.Group; doors: THREE.Group[]; drawers: THREE.Group[]; faucetTip: THREE.Vector3 };

/**
 * Balcão de pia: gabinete de madeira pintada com rodapé recuado, uma fileira de gavetas e quatro portas (a debaixo da
 * cuba ficou entreaberta), tampo de fórmica com o perfil de alumínio na frente, cuba de inox com borda, ralo e a
 * torneira de parede com a cruzeta. `sinkX` é o centro da cuba ao longo do comprimento.
 */
export function buildSinkCounter(t: CopaTools, len: number, depth: number, top: number, sinkX: number): SinkCounterParts {
  const { T, mats } = t;
  const root = t.group(new T.Group(), 0, 0, 0, 0, "balcao-pia");
  root.removeFromParent();
  const plinth = 0.1;
  const slab = 0.03;
  const bodyH = top - slab - plinth;
  const back = -depth / 2;
  // rodapé recuado (preto de chão molhado) e o corpo
  t.rbox(len - 0.02, plinth, depth - 0.08, 0.004, mats.rubber, root, 0, plinth / 2, -0.04, { maxCell: 0.3 });
  // o corpo em três blocos: o vão debaixo da cuba é mais baixo (a cuba entra nele)
  const sinkW0 = 0.5 + 0.06;
  const leftW = sinkX - sinkW0 / 2 + len / 2;
  const rightW = len / 2 - (sinkX + sinkW0 / 2);
  t.rbox(leftW, bodyH, depth - 0.02, 0.006, mats.cabinet, root, -len / 2 + leftW / 2, plinth + bodyH / 2, -0.01, { maxCell: 0.25 });
  t.rbox(rightW, bodyH, depth - 0.02, 0.006, mats.cabinet, root, len / 2 - rightW / 2, plinth + bodyH / 2, -0.01, { maxCell: 0.25 });
  const lowH = bodyH - 0.2;
  t.rbox(sinkW0, lowH, depth - 0.02, 0.006, mats.cabinet, root, sinkX, plinth + lowH / 2, -0.01, { maxCell: 0.25 });
  t.rbox(sinkW0, 0.2, 0.02, 0.004, mats.cabinet, root, sinkX, plinth + lowH + 0.1, depth / 2 - 0.03, {});
  // frentes: gavetas (14 cm) em cima, portas embaixo; 4 módulos
  const mods = 4;
  const modW = len / mods;
  const gap = 0.004;
  const front = depth / 2 - 0.02 + 0.009;
  const drawerH = 0.14;
  const doorH = bodyH - drawerH - 3 * gap;
  const doors: THREE.Group[] = [];
  const drawers: THREE.Group[] = [];
  for (let i = 0; i < mods; i++) {
    const cx = -len / 2 + modW * (i + 0.5);
    const dw = modW - 2 * gap;
    // gaveta (solta: o jogo pode abrir)
    const dg = t.group(root, cx, plinth + bodyH - gap - drawerH / 2, front, 0, `balcao-pia:gaveta-${i + 1}`);
    t.rbox(dw, drawerH, 0.018, 0.004, mats.cabinet, dg, 0, 0, 0, { maxCell: 0.12 });
    brassKnob(t, dg, 0, 0, 0.009);
    drawers.push(dg);
    // porta com dobradiça do lado de fora do módulo; a da cuba ficou entreaberta
    const hingeLeft = i % 2 === 0;
    const hx = cx + (hingeLeft ? -dw / 2 : dw / 2);
    const door = t.group(root, hx, plinth + gap + doorH / 2, front, 0, `balcao-pia:porta-${i + 1}`);
    const sx = hingeLeft ? 1 : -1;
    panelDoorLeaf(t, door, dw, doorH, (sx * dw) / 2);
    brassKnob(t, door, sx * (dw - 0.03), doorH / 2 - 0.08, 0.018);
    for (const y of [doorH / 2 - 0.07, -doorH / 2 + 0.07]) t.cyl(0.005, 0.005, 0.05, 12, mats.brass, door, 0, y, -0.002);
    const ajar = Math.abs(cx - sinkX) < modW / 2 ? sx * -0.32 : 0;
    door.rotation.y = ajar;
    // a última porta cedeu na dobradiça (1,5°): nada em fileira perfeita
    if (i === mods - 1) door.rotation.z = sx * 0.026;
    doors.push(door);
    // o escuro de dentro aparece pela porta entreaberta
    if (ajar) t.rbox(dw - 0.02, doorH - 0.02, 0.01, 0.002, mats.cabinetInside, root, cx, plinth + gap + doorH / 2, front - 0.03, {});
  }
  // tampo de fórmica em quatro partes em volta da cuba (o vão da cuba de verdade), perfil de alumínio na frente
  const sinkW = 0.5;
  const sinkD = 0.36;
  const sinkZ = 0.02;
  const ty = top - slab / 2;
  const leftL = sinkX - sinkW / 2 + len / 2;
  const rightL = len / 2 - (sinkX + sinkW / 2);
  t.rbox(leftL, slab, depth + 0.02, 0.003, mats.formica, root, -len / 2 + leftL / 2, ty, 0.01, { maxCell: 0.2 });
  t.rbox(rightL, slab, depth + 0.02, 0.003, mats.formica, root, len / 2 - rightL / 2, ty, 0.01, { maxCell: 0.2 });
  const frontStrip = depth / 2 + 0.02 - (sinkZ + sinkD / 2);
  const backStrip = sinkZ - sinkD / 2 - back;
  t.rbox(sinkW, slab, frontStrip, 0.003, mats.formica, root, sinkX, ty, depth / 2 + 0.02 - frontStrip / 2, {});
  t.rbox(sinkW, slab, backStrip, 0.003, mats.formica, root, sinkX, ty, back + backStrip / 2, {});
  t.rbox(len + 0.004, slab + 0.004, 0.005, 0.0015, mats.alu, root, 0, ty, depth / 2 + 0.0225, { maxCell: 0.3 });
  // cuba de inox: borda, quatro paredes, fundo com ralo
  const cube = t.group(root, sinkX, top, sinkZ, 0, "balcao-pia:cuba");
  const rim = 0.025;
  const deep = 0.17;
  for (const s of [-1, 1]) {
    t.rbox(sinkW + 2 * rim, 0.004, rim, 0.0015, mats.steel, cube, 0, 0.002, s * (sinkD / 2 + rim / 2), {});
    t.rbox(rim, 0.004, sinkD, 0.0015, mats.steel, cube, s * (sinkW / 2 + rim / 2), 0.002, 0, {});
    t.rbox(0.006, deep, sinkD, 0.002, mats.steel, cube, s * (sinkW / 2 - 0.003), -deep / 2, 0, {});
    t.rbox(sinkW, deep, 0.006, 0.002, mats.steel, cube, 0, -deep / 2, s * (sinkD / 2 - 0.003), {});
  }
  t.rbox(sinkW, 0.006, sinkD, 0.002, mats.steel, cube, 0, -deep, 0, {});
  t.lathe(
    [
      [0, 0],
      [0.032, 0],
      [0.034, 0.002],
      [0.028, 0.003],
      [0, 0.0025],
    ],
    32,
    mats.chrome,
    cube,
    0.08,
    -deep + 0.003,
    0.05,
  );
  t.cyl(0.026, 0.026, 0.0015, 20, mats.cast, cube, 0.08, -deep + 0.0068, 0.05);
  // torneira de parede: canopla, corpo, bica curva para dentro da cuba, cruzeta; uma gota pendurada na ponta
  const faucet = t.group(root, sinkX, top + 0.22, back + 0.005, 0, "balcao-pia:torneira");
  t.lathe(
    [
      [0, 0],
      [0.03, 0],
      [0.03, 0.004],
      [0.018, 0.012],
      [0, 0.013],
    ],
    36,
    mats.chrome,
    faucet,
    0,
    0,
    0,
    { rx: Math.PI / 2 },
  );
  t.cyl(0.012, 0.012, 0.07, 24, mats.chrome, faucet, 0, 0, 0.045, { rx: Math.PI / 2 });
  const tip: V3 = [0, -0.07, 0.19];
  t.tube(
    [
      [0, 0, 0.07],
      [0, 0.012, 0.12],
      [0, 0, 0.17],
      [0, -0.04, 0.19],
      tip,
    ],
    0.009,
    mats.chrome,
    faucet,
    { seg: 32, radial: 14 },
  );
  t.cyl(0.006, 0.006, 0.05, 16, mats.chrome, faucet, 0, 0.03, 0.05);
  const cross = t.group(faucet, 0, 0.058, 0.05, 0.4, "balcao-pia:cruzeta");
  for (const a of [0, Math.PI / 2]) t.rbox(0.07, 0.01, 0.012, 0.005, mats.chrome, cross, 0, 0, 0, { ry: a });
  t.lathe(
    [
      [0, 0],
      [0.012, 0],
      [0.008, 0.012],
      [0, 0.014],
    ],
    20,
    mats.chrome,
    cross,
    0,
    0.004,
    0,
  );
  t.m.mesh(new T.SphereGeometry(0.0035, 10, 8), mats.water, faucet, tip[0], tip[1] - 0.006, tip[2], { cast: false }).scale.y = 1.4;
  return { root, doors, drawers, faucetTip: new T.Vector3(sinkX, top + 0.22 + tip[1], back + 0.005 + tip[2]) };
}

/* ------------------------------------------------------------------ armário aéreo */

/**
 * Armário aéreo de três portas na mesma madeira pintada; a do meio ficou aberta (alguém pegou um copo e não fechou):
 * dentro, a prateleira com a pilha de pratos e três copos americanos de boca para baixo.
 */
export function buildWallCabinet(t: CopaTools, w: number, h: number, d: number): { root: THREE.Group; doors: THREE.Group[] } {
  const { T, mats } = t;
  const root = new T.Group();
  root.name = "armario-aereo";
  const wall = 0.018;
  // caixa: laterais, tampo, fundo, costas, prateleira
  for (const s of [-1, 1]) t.rbox(wall, h, d, 0.004, mats.cabinet, root, s * (w / 2 - wall / 2), h / 2, 0, { maxCell: 0.2 });
  for (const y of [wall / 2, h - wall / 2]) t.rbox(w, wall, d, 0.004, mats.cabinet, root, 0, y, 0, { maxCell: 0.2 });
  t.rbox(w - 2 * wall, h - 2 * wall, 0.008, 0.002, mats.cabinetInside, root, 0, h / 2, -d / 2 + 0.006, { maxCell: 0.2 });
  t.rbox(w - 2 * wall, 0.016, d - 0.03, 0.003, mats.cabinetInside, root, 0, h * 0.52, -0.01, { maxCell: 0.2 });
  // a cornija de cima (moldura simples) e a sanca de baixo
  t.rbox(w + 0.03, 0.03, d + 0.02, 0.008, mats.cabinet, root, 0, h + 0.015, 0.01, { maxCell: 0.3 });
  const doors: THREE.Group[] = [];
  const n = 3;
  const dw = (w - 0.008) / n - 0.004;
  for (let i = 0; i < n; i++) {
    const x0 = -w / 2 + 0.004 + i * (dw + 0.004);
    const hingeLeft = i === 0 || i === 1;
    const hx = hingeLeft ? x0 : x0 + dw;
    const sx = hingeLeft ? 1 : -1;
    const door = t.group(root, hx, h / 2, d / 2 + 0.009, 0, `armario-aereo:porta-${i + 1}`);
    panelDoorLeaf(t, door, dw, h - 0.008, (sx * dw) / 2);
    brassKnob(t, door, sx * (dw - 0.028), -h / 2 + 0.07, 0.018);
    door.rotation.y = i === 1 ? -1.25 : 0;
    doors.push(door);
  }
  // dentro, na prateleira de baixo: pilha de pratos fundos e três copos americanos emborcados
  const shelfY = wall;
  for (let k = 0; k < 6; k++) {
    const plate = t.lathe(
      [
        [0, 0],
        [0.06, 0],
        [0.065, 0.004],
        [0.1, 0.018],
        [0.108, 0.024],
        [0.104, 0.026],
        [0.095, 0.02],
        [0.06, 0.007],
        [0, 0.006],
      ],
      40,
      mats.enamelMug,
      root,
      -w / 2 + 0.16 + (k % 2) * 0.002,
      shelfY + k * 0.012,
      -0.01,
    );
    uvByRadius(plate.geometry, 0.108);
  }
  for (let k = 0; k < 3; k++) {
    const glass = t.lathe(
      [
        [0, 0.085],
        [0.034, 0.085],
        [0.036, 0.06],
        [0.033, 0.04],
        [0.03, 0.002],
        [0.028, 0],
        [0.026, 0.002],
        [0.028, 0.04],
        [0.031, 0.06],
        [0.03, 0.08],
        [0, 0.08],
      ],
      36,
      mats.glass,
      root,
      w / 2 - 0.12 - k * 0.075,
      shelfY,
      0.01 - (k % 2) * 0.04,
      { cast: false },
    );
    glass.renderOrder = 2;
  }
  // na de cima: o pacote de filtro de papel que ninguém usa (o café é de pano) e uma lata
  const pack = t.mats.painted(
    "pacote-filtro",
    (g, cw, ch) => {
      g.fillStyle = "#e9e1cc";
      g.fillRect(0, 0, cw, ch);
      g.fillStyle = "#a3322a";
      g.fillRect(0, ch * 0.08, cw, ch * 0.22);
      g.fillStyle = "#f3ead2";
      g.font = `bold ${ch * 0.13}px Georgia, serif`;
      g.textAlign = "center";
      g.fillText("FILTRO", cw / 2, ch * 0.24);
      g.fillStyle = "#3a2a1a";
      g.font = `${ch * 0.07}px Georgia, serif`;
      g.fillText("de papel · nº 103", cw / 2, ch * 0.45);
      g.fillText("30 unidades", cw / 2, ch * 0.56);
      g.fillStyle = "rgba(120,90,50,.25)";
      g.fillRect(0, ch * 0.85, cw, ch * 0.15);
    },
    256,
    { roughness: 0.9 },
  );
  const box = t.rbox(0.12, 0.16, 0.06, 0.006, pack, root, -w / 2 + 0.12, h * 0.52 + 0.088, -0.02, {});
  box.rotation.set(0, 0.25, 0.06);
  return { root, doors };
}

/* ------------------------------------------------------------------ fogão */

export type StoveParts = {
  root: THREE.Group;
  /** Os quatro botões do gás (eixo: +z do grupo; girar `rotation.z`). Ordem: boca 1 (frente/esquerda) … 4. */
  knobs: THREE.Group[];
  /** As quatro bocas (centro do queimador), na mesma ordem. */
  burners: THREE.Group[];
  /** As chamas de cada boca, apagadas. */
  flames: THREE.Mesh[];
  /** O botão de acendimento automático no painel (afunda em z). */
  igniter: THREE.Group;
  /** A porta do forno (dobradiça embaixo: girar `rotation.x` positivo abre). */
  ovenDoor: THREE.Group;
  /** O puxador do forno (onde o pano fica pendurado), no referencial da porta. */
  ovenHandle: { y: number; z: number; len: number };
};

/**
 * Fogão de quatro bocas, esmalte branco amarelado: mesa de esmalte com os queimadores de ferro, bacias cromadas e as
 * trempes; o espelho de trás; o painel com quatro botões de baquelite (saia cromada, risco de posição) e o botão do
 * acendimento; a porta do forno com o visor e o puxador cromado; a gaveta de baixo; os pés. Medidas: 52 cm de largura, 58 de fundo, mesa a `top`.
 */
export function buildStove(t: CopaTools, top: number): StoveParts {
  const { T, mats } = t;
  const root = new T.Group();
  root.name = "fogao";
  const W = 0.52;
  const D = 0.56;
  const feet = 0.04;
  const bodyH = top - feet - 0.012;
  t.rbox(W, bodyH, D, 0.018, mats.appliance, root, 0, feet + bodyH / 2, 0, { maxCell: 0.15 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) t.cyl(0.016, 0.02, feet, 16, mats.rubber, root, sx * (W / 2 - 0.05), feet / 2, sz * (D / 2 - 0.05));
  // mesa (tampo) de esmalte preto e o espelho de trás
  t.rbox(W + 0.006, 0.014, D + 0.006, 0.006, mats.bakelite, root, 0, top - 0.007, 0, { maxCell: 0.12 });
  t.rbox(W, 0.1, 0.02, 0.006, mats.appliance, root, 0, top + 0.05, -D / 2 + 0.01, { maxCell: 0.15 });
  // bocas: frente esquerda, frente direita, fundo esquerda, fundo direita (frente = +z)
  const spots: [number, number][] = [
    [-0.125, 0.115],
    [0.125, 0.115],
    [-0.125, -0.13],
    [0.125, -0.13],
  ];
  const burners: THREE.Group[] = [];
  const flames: THREE.Mesh[] = [];
  spots.forEach(([bx, bz], i) => {
    const b = t.group(root, bx, top, bz, 0, `fogao:boca-${i + 1}`);
    // bacia cromada (borda gasta), queimador de ferro com a coroa de furos, espalhador
    t.lathe(
      [
        [0.03, 0.0005],
        [0.075, 0.003],
        [0.085, 0.006],
        [0.087, 0.004],
        [0.08, 0.002],
        [0.03, 0.0015],
      ],
      32,
      mats.chrome,
      b,
      0,
      0,
      0,
    );
    t.lathe(
      [
        [0.024, 0],
        [0.036, 0.002],
        [0.037, 0.016],
        [0.032, 0.018],
        [0.024, 0.018],
      ],
      24,
      mats.cast,
      b,
      0,
      0,
      0,
    );
    t.lathe(
      [
        [0, 0.018],
        [0.034, 0.018],
        [0.035, 0.022],
        [0.02, 0.026],
        [0, 0.027],
      ],
      24,
      mats.cast,
      b,
      0,
      0,
      0,
    );
    // trempe de ferro: aro e quatro braços, apoiada em pés
    t.m.mesh(new T.TorusGeometry(0.088, 0.0045, 6, 32).rotateX(Math.PI / 2), mats.iron, b, 0, 0.035, 0, {});
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
      const arm = t.rbox(0.07, 0.009, 0.009, 0.003, mats.iron, b, Math.cos(a) * 0.06, 0.038, Math.sin(a) * 0.06, { ry: -a });
      arm.userData.part = "trempe";
      t.rbox(0.009, 0.035, 0.009, 0.003, mats.iron, b, Math.cos(a) * 0.092, 0.0175, Math.sin(a) * 0.092, {});
    }
    // chama azul (apagada): coroa de línguas numa malha só
    const flame = t.lathe(
      [
        [0.036, 0],
        [0.04, 0.006],
        [0.034, 0.016],
        [0.022, 0.022],
        [0.03, 0.012],
        [0.03, 0.002],
      ],
      24,
      mats.flame,
      b,
      0,
      0.018,
      0,
      { cast: false, recv: false },
    );
    flame.name = `fogao:chama-${i + 1}`;
    flame.userData.lit = false;
    flame.visible = false;
    flames.push(flame);
    burners.push(b);
  });
  // painel: faixa de esmalte com os botões
  const panelY = top - 0.07;
  const panelZ = D / 2;
  const knobs: THREE.Group[] = [];
  [-0.18, -0.06, 0.06, 0.18].forEach((kx, i) => {
    const k = t.group(root, kx, panelY, panelZ + 0.002, 0, `fogao:botao-${i + 1}`);
    t.lathe(
      [
        [0, 0],
        [0.022, 0],
        [0.024, 0.003],
        [0.022, 0.005],
      ],
      32,
      mats.chrome,
      k,
      0,
      0,
      0,
      { rx: Math.PI / 2 },
    );
    t.lathe(
      [
        [0.019, 0.004],
        [0.019, 0.016],
        [0.017, 0.022],
        [0.012, 0.026],
        [0, 0.027],
      ],
      32,
      mats.bakelite,
      k,
      0,
      0,
      0,
      { rx: Math.PI / 2 },
    );
    // a aba de pegar e o risco branco de posição
    t.rbox(0.008, 0.032, 0.018, 0.003, mats.bakelite, k, 0, 0, 0.03, {});
    t.rbox(0.0025, 0.012, 0.002, 0.001, mats.appliance, k, 0, 0.011, 0.0395, {});
    // o mostrador de posições pintado em volta (desligado, máximo, mínimo)
    for (const a of [0, -1.6, -2.8]) t.rbox(0.002, 0.006, 0.0015, 0.0006, mats.bakelite, root, kx + Math.sin(a) * 0.03, panelY + Math.cos(a) * 0.03, panelZ + 0.001, { rz: -a });
    knobs.push(k);
  });
  const igniter = t.group(root, 0.235, panelY + 0.005, panelZ + 0.002, 0, "fogao:acendedor");
  t.lathe(
    [
      [0, 0],
      [0.011, 0],
      [0.011, 0.004],
    ],
    24,
    mats.chrome,
    igniter,
    0,
    0,
    0,
    { rx: Math.PI / 2 },
  );
  t.lathe(
    [
      [0.008, 0.003],
      [0.008, 0.008],
      [0.006, 0.011],
      [0, 0.012],
    ],
    24,
    mats.plasticRed,
    igniter,
    0,
    0,
    0,
    { rx: Math.PI / 2 },
  );
  // porta do forno: dobradiça embaixo, visor, puxador cromado com os suportes
  const doorH = 0.5;
  const doorY0 = feet + 0.12;
  const ovenDoor = t.group(root, 0, doorY0, D / 2 + 0.004, 0, "fogao:forno");
  t.rbox(W - 0.03, doorH, 0.03, 0.012, mats.appliance, ovenDoor, 0, doorH / 2, 0.008, { maxCell: 0.12 });
  const glass = t.kit.surface("hotel:copa:visor-forno", { roughness: 0.12, metalness: 0.2 });
  if (!glass.map) glass.map = t.kit.paint("hotel:copa:visor-forno", drawOvenGlass, 256, "color");
  t.rbox(0.3, 0.2, 0.004, 0.006, glass, ovenDoor, 0, doorH * 0.52, 0.024, {});
  t.rbox(0.33, 0.23, 0.004, 0.008, mats.chrome, ovenDoor, 0, doorH * 0.52, 0.0225, {});
  const handle = { y: doorH - 0.045, z: 0.06, len: W - 0.1 };
  t.cyl(0.007, 0.007, handle.len, 20, mats.chrome, ovenDoor, 0, handle.y, handle.z, { rz: Math.PI / 2 });
  for (const s of [-1, 1]) t.rbox(0.014, 0.014, 0.04, 0.005, mats.chrome, ovenDoor, s * (handle.len / 2 - 0.02), handle.y, 0.04, {});
  // gaveta de baixo (de assadeira) com o puxador embutido
  t.rbox(W - 0.03, 0.09, 0.02, 0.008, mats.appliance, root, 0, feet + 0.06, D / 2 + 0.004, { maxCell: 0.15 });
  t.rbox(0.16, 0.012, 0.008, 0.003, mats.chrome, root, 0, feet + 0.08, D / 2 + 0.017, {});
  // a mangueira do gás sai de trás, pelo lado esquerdo
  for (const o of [...knobs, igniter, ovenDoor]) o.userData.dynamic = true;
  for (const f of flames) f.userData.dynamic = true;
  return { root, knobs, burners, flames, igniter, ovenDoor, ovenHandle: handle };
}

/* ------------------------------------------------------------------ botijão */

/**
 * Botijão de 13 kg: casco de aço pintado e gasto (a tinta descascada na base, a alça-protetor de cima com os furos),
 * o registro (regulador) com o botão de abrir o gás e a mangueira. `hose` é o caminho da mangueira até o fogão, no
 * referencial do botijão.
 */
export function buildGasBottle(t: CopaTools, hose: readonly V3[]): { root: THREE.Group; valve: THREE.Group } {
  const { T, mats } = t;
  const root = new T.Group();
  root.name = "botijao";
  const R = 0.16;
  t.lathe(
    [
      [0, 0.002],
      [0.13, 0.002],
      [0.135, 0],
      [0.142, 0.03],
      [0.13, 0.035],
      [0.15, 0.06],
      [R, 0.1],
      [R, 0.33],
      [0.15, 0.39],
      [0.12, 0.42],
      [0.07, 0.44],
      [0.03, 0.448],
      [0, 0.45],
    ],
    56,
    mats.gasPaint,
    root,
    0,
    0,
    0,
  );
  // cordão de solda no meio do casco
  t.m.mesh(new T.TorusGeometry(R + 0.001, 0.004, 8, 64).rotateX(Math.PI / 2), mats.gasPaint, root, 0, 0.215, 0, {});
  // alça-protetor: anel com as janelas recortadas (quatro segmentos)
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2;
    const seg = t.lathe(
      [
        [0.095, 0],
        [0.1, 0],
        [0.1, 0.13],
        [0.106, 0.14],
        [0.1, 0.145],
        [0.094, 0.14],
        [0.095, 0],
      ],
      14,
      mats.gasPaint,
      root,
      0,
      0.42,
      0,
      { phiLength: Math.PI / 2 - 0.5 },
    );
    seg.rotation.y = a + 0.25;
  }
  // válvula e regulador com o botão (o registro do gás)
  t.cyl(0.018, 0.022, 0.03, 20, mats.brass, root, 0, 0.465, 0);
  const valve = t.group(root, 0, 0.49, 0, 0, "botijao:registro");
  t.lathe(
    [
      [0, 0],
      [0.04, 0],
      [0.042, 0.02],
      [0.03, 0.035],
      [0, 0.036],
    ],
    32,
    t.mats.plasticYellow,
    valve,
    0,
    0,
    0,
  );
  t.rbox(0.05, 0.014, 0.012, 0.005, t.mats.plasticRed, valve, 0, 0.042, 0, {});
  valve.userData.dynamic = true;
  // o regulador (disco com o bico da mangueira), por cima da gola, à vista
  const reg = t.group(root, 0.045, 0.505, 0, 0, "botijao:regulador");
  t.lathe(
    [
      [0, 0],
      [0.032, 0],
      [0.034, 0.012],
      [0.028, 0.022],
      [0, 0.024],
    ],
    32,
    t.kit.surface("hotel:copa:regulador", { color: 0x9a9c98, roughness: 0.4, metalness: 0.7 }),
    reg,
    0,
    0,
    0,
    { rz: Math.PI / 2 },
  );
  t.cyl(0.006, 0.005, 0.03, 12, mats.brass, reg, 0.035, 0, 0, { rz: Math.PI / 2 });
  // mangueira transparente amarelada
  t.tube(hose, 0.007, t.kit.surface("hotel:copa:mangueira", { color: 0xb8a060, roughness: 0.35, transparent: true, opacity: 0.85 }), root, { seg: 48, radial: 8, cast: false });
  return { root, valve };
}

/* ------------------------------------------------------------------ geladeira */

/**
 * Geladeira velha de cantos redondos (anos 60): corpo e porta de esmalte, a borracha da porta, o puxador de alavanca
 * cromado, a plaquinha "Polar", os pés; em cima, a toalhinha de crochê e o pinguim de louça.
 */
export function buildFridge(t: CopaTools, w: number, h: number, d: number): { root: THREE.Group; door: THREE.Group } {
  const { T, mats } = t;
  const root = new T.Group();
  root.name = "geladeira";
  const feet = 0.06;
  const bodyD = d - 0.06;
  t.rbox(w, h - feet, bodyD, 0.06, mats.applianceFridge, root, 0, feet + (h - feet) / 2, -0.03, { maxCell: 0.15, soft: true });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) t.cyl(0.02, 0.016, feet, 16, mats.chrome, root, sx * (w / 2 - 0.07), feet / 2, sz * (bodyD / 2 - 0.08) - 0.03);
  // porta (dobradiça à direita de quem olha) com a borracha
  const door = t.group(root, w / 2 - 0.01, feet + 0.02, bodyD / 2 - 0.03, 0, "geladeira:porta");
  const dh = h - feet - 0.06;
  t.rbox(w - 0.02, 0.012 + dh - 0.02, 0.012, 0.03, mats.rubber, door, -(w - 0.02) / 2, dh / 2, 0.006, { maxCell: 0.3 });
  t.rbox(w - 0.02, dh, 0.05, 0.05, mats.applianceFridge, door, -(w - 0.02) / 2, dh / 2, 0.035, { maxCell: 0.15, soft: true });
  // puxador de alavanca: base cromada e o cabo
  const hy = dh * 0.62;
  const hx = -(w - 0.02) + 0.06;
  t.rbox(0.04, 0.12, 0.02, 0.01, mats.chrome, door, hx, hy, 0.07, {});
  t.tube(
    [
      [hx, hy + 0.04, 0.078],
      [hx - 0.005, hy + 0.02, 0.1],
      [hx - 0.01, hy - 0.06, 0.098],
      [hx - 0.008, hy - 0.11, 0.085],
    ],
    0.009,
    mats.chrome,
    door,
    { seg: 24, radial: 12 },
  );
  // plaquinha da marca
  const badge = t.kit.surface("hotel:copa:geladeira-placa", { roughness: 0.25, metalness: 0.7 });
  if (!badge.map) badge.map = t.kit.paint("hotel:copa:geladeira-placa", drawFridgeBadge, 256, "color");
  t.rbox(0.11, 0.035, 0.004, 0.006, badge, door, -(w - 0.02) / 2, dh * 0.86, 0.061, {});
  // em cima: a toalhinha de crochê (borda de bicos) e o pinguim de louça
  const topY = h;
  t.lathe(
    [
      [0, 0],
      [0.14, 0],
      [0.15, 0.002],
      [0.14, 0.004],
      [0, 0.004],
    ],
    64,
    t.mats.painted(
      "croche",
      (g, w, h) => {
        // o torneado põe u na volta e v do centro à borda: anéis de furos e o leque de bicos na ponta
        g.fillStyle = "#e6dfcb";
        g.fillRect(0, 0, w, h);
        g.fillStyle = "#3a3026";
        for (let ring = 1; ring < 7; ring++) {
          const y = h * (1 - ring / 7.5);
          const n = 8 + ring * 6;
          for (let i = 0; i < n; i++) {
            g.beginPath();
            g.ellipse(((i + (ring % 2) * 0.5) / n) * w, y, w / n / 4, h / 40, 0, 0, Math.PI * 2);
            g.fill();
          }
        }
        g.strokeStyle = "rgba(150,135,110,.6)";
        for (let x = 0; x < w; x += 3) {
          g.beginPath();
          g.moveTo(x, 0);
          g.lineTo(x + 2, h);
          g.stroke();
        }
      },
      512,
      { roughness: 0.98 },
    ),
    root,
    0.02,
    topY - 0.002,
    0.0,
  );
  const peng = t.group(root, 0.05, topY + 0.002, 0.02, 0.5, "pinguim");
  const black = t.kit.surface("hotel:copa:louca-preta", { color: 0x0e0e10, roughness: 0.12 });
  const white = t.kit.surface("hotel:copa:louca-branca", { color: 0xe8e4da, roughness: 0.12 });
  t.lathe(
    [
      [0, 0],
      [0.036, 0],
      [0.043, 0.008],
      [0.047, 0.022],
      [0.048, 0.04],
      [0.047, 0.06],
      [0.044, 0.08],
      [0.04, 0.1],
      [0.035, 0.12],
      [0.031, 0.138],
      [0.03, 0.15],
      [0.032, 0.162],
      [0.033, 0.172],
      [0.031, 0.184],
      [0.025, 0.194],
      [0.015, 0.199],
      [0, 0.2],
    ],
    72,
    black,
    peng,
    0,
    0,
    0,
  );
  const belly = t.lathe(
    [
      [0, 0.01],
      [0.03, 0.01],
      [0.039, 0.025],
      [0.044, 0.05],
      [0.044, 0.07],
      [0.041, 0.095],
      [0.034, 0.115],
      [0.02, 0.128],
      [0, 0.13],
    ],
    56,
    white,
    peng,
    0,
    0,
    0.012,
  );
  belly.scale.set(0.9, 1, 0.75);
  t.m.mesh(new T.ConeGeometry(0.011, 0.035, 16).rotateX(Math.PI / 2), t.mats.plasticYellow, peng, 0, 0.17, 0.04, {});
  for (const s of [-1, 1]) t.m.mesh(new T.SphereGeometry(0.006, 12, 8), white, peng, s * 0.016, 0.182, 0.024, {});
  return { root, door };
}

/* ------------------------------------------------------------------ mesa e cadeira */

/** Mesa de fórmica de bar: tampo com a cinta de alumínio canelada, saia, quatro pés palito de tubo cromado com ponteira. */
export function buildTable(t: CopaTools, w: number, d: number, h: number): THREE.Group {
  const { T, mats } = t;
  const root = new T.Group();
  root.name = "mesa-copa";
  const slab = 0.025;
  t.rbox(w, slab, d, 0.008, mats.formicaTable, root, 0, h - slab / 2, 0, { maxCell: 0.2 });
  // cinta de alumínio em volta do tampo
  for (const s of [-1, 1]) {
    t.rbox(w + 0.006, slab + 0.004, 0.004, 0.0015, mats.alu, root, 0, h - slab / 2, s * (d / 2 + 0.001), { maxCell: 0.3 });
    t.rbox(0.004, slab + 0.004, d + 0.006, 0.0015, mats.alu, root, s * (w / 2 + 0.001), h - slab / 2, 0, { maxCell: 0.3 });
  }
  // saia de madeira pintada por baixo
  for (const s of [-1, 1]) {
    t.rbox(w - 0.12, 0.07, 0.018, 0.004, mats.cabinet, root, 0, h - slab - 0.035, s * (d / 2 - 0.06), {});
    t.rbox(0.018, 0.07, d - 0.12, 0.004, mats.cabinet, root, s * (w / 2 - 0.06), h - slab - 0.035, 0, {});
  }
  // pés palito: tubo cônico, levemente abertos, ponteira de borracha
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const x = sx * (w / 2 - 0.07);
      const z = sz * (d / 2 - 0.07);
      const legH = h - slab - 0.02;
      const leg = t.cyl(0.013, 0.009, legH, 20, mats.chrome, root, x + sx * 0.012, legH / 2 + 0.02, z + sz * 0.012);
      leg.rotation.set(sz * 0.05, 0, -sx * 0.05);
      t.cyl(0.011, 0.012, 0.022, 16, mats.rubber, root, x + sx * 0.03, 0.011, z + sz * 0.03);
    }
  return root;
}

/** Cadeira de copa de tubo cromado com assento e encosto de napa; `torn` põe o rasgo remendado com fita. */
export function buildChair(t: CopaTools, torn: boolean): THREE.Group {
  const { mats } = t;
  const root = new t.T.Group();
  root.name = "cadeira-copa";
  const seatH = 0.46;
  const w = 0.4;
  const d = 0.4;
  const r = 0.011;
  // pernas da frente e as de trás que sobem até o encosto (um tubo só, dobrado)
  for (const s of [-1, 1]) {
    const x = s * (w / 2 - 0.03);
    t.tube(
      [
        [x, 0, d / 2 - 0.02],
        [x, seatH * 0.5, d / 2 - 0.03],
        [x, seatH - 0.02, d / 2 - 0.035],
        [x, seatH - 0.02, -d / 2 + 0.04],
      ],
      r,
      mats.chrome,
      root,
      { seg: 24, radial: 8 },
    );
    t.tube(
      [
        [x, 0, -d / 2 + 0.01],
        [x, seatH * 0.5, -d / 2 + 0.025],
        [x, seatH - 0.02, -d / 2 + 0.035],
        [x, seatH + 0.2, -d / 2 + 0.01],
        [x, seatH + 0.38, -d / 2 - 0.02],
      ],
      r,
      mats.chrome,
      root,
      { seg: 28, radial: 8 },
    );
    t.cyl(0.012, 0.013, 0.02, 14, mats.rubber, root, x, 0.01, d / 2 - 0.02);
    t.cyl(0.012, 0.013, 0.02, 14, mats.rubber, root, x, 0.01, -d / 2 + 0.01);
  }
  // travessa entre as pernas
  t.cyl(0.008, 0.008, w - 0.06, 12, mats.chrome, root, 0, 0.16, d / 2 - 0.028, { rz: Math.PI / 2 });
  t.cyl(0.008, 0.008, w - 0.06, 12, mats.chrome, root, 0, 0.16, -d / 2 + 0.02, { rz: Math.PI / 2 });
  // assento estofado (base de compensado + a napa estufada)
  t.rbox(w - 0.02, 0.015, d - 0.02, 0.004, mats.woodRaw, root, 0, seatH - 0.005, 0, {});
  t.rbox(w, 0.05, d, 0.022, torn ? mats.vinyl : mats.vinylWhole, root, 0, seatH + 0.024, 0, { maxCell: 0.08, puff: 0.012, soft: true });
  // encosto curvo
  const back = t.rbox(w - 0.02, 0.15, 0.035, 0.016, mats.vinylWhole, root, 0, seatH + 0.3, -d / 2 - 0.012, { maxCell: 0.08, soft: true });
  back.rotation.x = -0.12;
  return root;
}
