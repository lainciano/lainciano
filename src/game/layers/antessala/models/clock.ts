import type * as THREE from "three";
import type { Maker } from "../../../render/kit";
import { chamferBox } from "../../../render/shapes";
import { atlasCell, createAssembly, type Cell } from "./assemble";
import { CLOCK_ATLAS, CLOCK_CELL, CLOCK_DIAL, drawClockAtlas, drawClockDial } from "./clock.textures";

/**
 * Relógio de parede de pêndulo (B11), em código: um regulador de madeira escura envernizada e craquelada, com a cabeça
 * em arco (o mostrador de esmalte marfim no fundo de um rebaixo, o aro de latão por cima), o corpo da caixa do pêndulo
 * (laterais, fundo escuro, travessas, soquete e cornija), o coroamento e a bolota de latão, e a PORTINHOLA da caixa: uma
 * folha de madeira com uma abertura oval (o vidro quebrou há muito) por onde se vê o pêndulo. Atrás da portinhola, na
 * base da caixa, o compartimento onde a relíquia espera (`RELIC_SEAT`).
 *
 * Parado em 04:44 (`CLOCK_TIME`), sem a chave de corda: os dois furos do mostrador estão vazios. O *memento mori* gravado
 * (a frase em arco e o sigilo) está no mostrador. A B18 dá corda: solta o `pendulum`, abre a `door`.
 *
 * Chamadas de desenho: o corpo (um atlas de 4 células: madeira, latão, preto, escuro; inclui ponteiros, aro e coroamento),
 * o mostrador (textura própria), o pêndulo e a portinhola (soltos, `dynamic`, atlas também): 4.
 *
 * Quadro local: origem no CENTRO do pé do soquete (y = 0), o fundo da caixa em z = 0, +z para a sala, +x à direita de
 * quem olha. Alturas: soquete 0–3 cm, caixa 3–47 cm, cabeça 47–84 cm (centro do mostrador em 66), coroamento até 90 cm.
 */

export const CLOCK = {
  head: { y0: 0.47, cy: 0.66, r: 0.18, depth: 0.12 },
  /** O furo do mostrador e o rebaixo (a face do mostrador fica 1,2 cm atrás da frente da cabeça). */
  hole: 0.131,
  dialZ: 0.108,
  box: { w: 0.3, d: 0.105, y0: 0.03, y1: 0.47, side: 0.016 },
  /** A abertura da caixa do pêndulo (a portinhola fecha ela, 1,5 mm de folga em volta). */
  opening: { w: 0.22, y0: 0.075, y1: 0.4 },
  pendulum: { pivotY: 0.425, pivotZ: 0.05, rod: 0.2, bobR: 0.04 },
  door: { w: 0.222, h: 0.322, t: 0.012 },
  hand: { hour: 0.07, minute: 0.108, z: [0.112, 0.1165] as const },
} as const;

/** A hora em que o relógio parou (bíblia §7, 5). */
export const CLOCK_TIME = { hour: 4, minute: 44 } as const;

/**
 * Ângulos dos ponteiros em GRAUS, medidos no sentido horário a partir das 12. A hora anda com os minutos (04:44 → 142°,
 * não 120°); o minuto, com os segundos (opcionais).
 */
export function handAngles(hour: number, minute: number, second = 0): { hour: number; minute: number } {
  const h = (((hour % 12) + 12) % 12) + minute / 60 + second / 3600;
  return { hour: (h * 30) % 360, minute: (((minute + second / 60) * 6) % 360 + 360) % 360 };
}

/** Giro (rad, em z) que leva um ponteiro desenhado para cima (12 h) ao ângulo horário `deg`. */
export const handRotation = (deg: number): number => (-deg * Math.PI) / 180;

/** O compartimento da relíquia, atrás da portinhola (quadro local do relógio): o centro do assento e a altura do chão dele. */
export const RELIC_SEAT = { x: 0, y: 0.1, z: 0.05 } as const;

type Pt = readonly [number, number];

/**
 * Polígono extrudado (com furos opcionais) de z = 0 a `depth`, com a UV planar 0..1 sobre a caixa `box` (a célula do atlas
 * cuida do resto). Normais planas por face.
 */
function extruded(T: typeof THREE, outline: readonly Pt[], holes: readonly (readonly Pt[])[], depth: number, box: { x: number; y: number; w: number; h: number }): THREE.BufferGeometry {
  const shape = new T.Shape(outline.map(([x, y]) => new T.Vector2(x, y)));
  for (const hole of holes) shape.holes.push(new T.Path(hole.map(([x, y]) => new T.Vector2(x, y))));
  const geo = new T.ExtrudeGeometry(shape, { depth, bevelEnabled: false, steps: 1 });
  const pos = geo.getAttribute("position");
  const uv = geo.getAttribute("uv");
  for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) - box.x) / box.w, (pos.getY(i) - box.y) / box.h);
  return geo;
}

/** Lados do furo do mostrador e do disco (os mesmos, para os vértices casarem). */
const CLOCK_DIAL_SIDES = 16;

const circle = (cx: number, cy: number, rx: number, ry: number, n: number): Pt[] => Array.from({ length: n }, (_, i): Pt => [cx + Math.cos((i / n) * Math.PI * 2) * rx, cy + Math.sin((i / n) * Math.PI * 2) * ry]);

/** Um ponteiro desenhado para cima (12 h) a partir do eixo, de 1,2 mm de espessura; a cauda passa do eixo. */
export function handGeometry(T: typeof THREE, kind: "hour" | "minute"): THREE.BufferGeometry {
  const tip = kind === "hour" ? CLOCK.hand.hour : CLOCK.hand.minute;
  const outline: Pt[] =
    kind === "hour"
      ? // ponteiro das horas: haste e uma lança de losango perto da ponta
        [[-0.0025, -0.022], [0.0025, -0.022], [0.0025, 0.026], [0.011, 0.04], [0.0025, 0.052], [0.0015, tip - 0.004], [0, tip], [-0.0015, tip - 0.004], [-0.0025, 0.052], [-0.011, 0.04], [-0.0025, 0.026]]
      : // ponteiro dos minutos: fino, alarga um pouco no meio e afina até a ponta
        [[-0.002, -0.028], [0.002, -0.028], [0.002, 0.06], [0.0035, 0.075], [0, tip], [-0.0035, 0.075], [-0.002, 0.06]];
  return extruded(T, outline, [], 0.0012, { x: -0.012, y: -0.03, w: 0.024, h: tip + 0.03 });
}

/** Perfil (raio, altura) do aro de latão, de fora para dentro; o Lathe só fica com a face para fora nesta ordem. */
export const RING_PROFILE: readonly (readonly [number, number])[] = [[0.14, 0], [0.14, 0.0025], [0.132, 0.004], [0.124, 0]];

/** Aro de latão em volta do mostrador (torneado, de pé: o eixo vira +z). */
export function ringGeometry(T: typeof THREE): THREE.BufferGeometry {
  const ring = new T.LatheGeometry(RING_PROFILE.map(([r, y]) => new T.Vector2(r, y)), 12);
  ring.rotateX(Math.PI / 2);
  return ring;
}

export type ClockParts = {
  root: THREE.Group;
  /** O corpo estático (caixa, cabeça, aro, ponteiros, coroamento). */
  body: THREE.Mesh;
  dial: THREE.Mesh;
  /** O pêndulo: o pivô fica no alto da caixa, balança em z; a B18 o solta. */
  pendulum: THREE.Group;
  pendulumMesh: THREE.Mesh;
  /** A portinhola: o pivô é a dobradiça da esquerda (gira em y); a B18 a abre. */
  door: THREE.Group;
  doorMesh: THREE.Mesh;
};

export function buildClock(m: Maker): ClockParts {
  const { T, kit } = m;
  const root = new T.Group();
  root.name = "relogio";
  const cell = (i: number): Cell => atlasCell(CLOCK_ATLAS.cols, CLOCK_ATLAS.rows, i, 0.006);
  const woodMat = kit.phong({ map: m.tex("relogio", drawClockAtlas, 256), shininess: 40, specular: 0x241a10 });
  const A = createAssembly(T);
  const box = (w: number, h: number, d: number, c: number, x: number, y: number, z: number, chamfer = 0) =>
    A.add(chamferBox(T, w, h, d, { chamfer, seg: 1, uv: { mode: "face" } }), cell(c), { x, y, z });

  // soquete e cornija (com chanfro), caixa do pêndulo: tábua de baixo, laterais, fundo escuro, travessas e o compartimento
  const B = CLOCK.box;
  box(0.34, 0.03, 0.115, CLOCK_CELL.wood, 0, 0.015, 0.0575, 0.004);
  box(B.w, 0.02, B.d, CLOCK_CELL.wood, 0, 0.04, B.d / 2);
  for (const s of [-1, 1]) box(B.side, B.y1 - 0.05, B.d, CLOCK_CELL.wood, s * (B.w / 2 - B.side / 2), (0.05 + B.y1) / 2, B.d / 2);
  box(B.w - 2 * B.side + 0.004, B.y1 - 0.05, 0.01, CLOCK_CELL.inner, 0, (0.05 + B.y1) / 2, 0.005);
  const front = B.d - 0.007;
  for (const s of [-1, 1]) box(B.w / 2 - CLOCK.opening.w / 2 - B.side, 0.4, 0.014, CLOCK_CELL.wood, s * (CLOCK.opening.w / 2 + (B.w / 2 - CLOCK.opening.w / 2 - B.side) / 2), 0.25, front);
  box(B.w - 2 * B.side, CLOCK.opening.y0 - 0.05, 0.014, CLOCK_CELL.wood, 0, (0.05 + CLOCK.opening.y0) / 2, front);
  box(B.w - 2 * B.side, 0.45 - CLOCK.opening.y1, 0.014, CLOCK_CELL.wood, 0, (CLOCK.opening.y1 + 0.45) / 2, front);
  box(0.34, 0.025, 0.118, CLOCK_CELL.wood, 0, 0.4625, 0.059, 0.005);
  box(0.19, 0.05, 0.06, CLOCK_CELL.inner, 0, 0.075, 0.05);

  // cabeça em arco com o furo do mostrador (rebaixo de 1,2 cm)
  const H = CLOCK.head;
  const outline: Pt[] = [[-H.r, H.y0], [H.r, H.y0], [H.r, H.cy], ...Array.from({ length: 9 }, (_, k): Pt => [Math.cos(((k + 1) * Math.PI) / 10) * H.r, H.cy + Math.sin(((k + 1) * Math.PI) / 10) * H.r]), [-H.r, H.cy]];
  A.add(extruded(T, outline, [circle(0, H.cy, CLOCK.hole, CLOCK.hole, CLOCK_DIAL_SIDES)], H.depth, { x: -H.r, y: H.y0, w: 2 * H.r, h: H.r + H.cy - H.y0 }), cell(CLOCK_CELL.wood));
  // aro de latão em volta do mostrador (perfil torneado, de pé)
  A.add(ringGeometry(T), cell(CLOCK_CELL.brass), { x: 0, y: H.cy, z: H.depth });
  // coroamento no alto e bolota embaixo (latão e madeira torneados)
  const finial = new T.LatheGeometry([[0.0001, 0], [0.012, 0], [0.007, 0.012], [0.0065, 0.02], [0.012, 0.032], [0.0001, 0.058]].map(([r, y]) => new T.Vector2(r, y)), 6);
  A.add(finial, cell(CLOCK_CELL.brass), { x: 0, y: H.cy + H.r, z: H.depth / 2 });
  const acorn = new T.LatheGeometry([[0.0001, -0.036], [0.007, -0.03], [0.0135, -0.018], [0.011, -0.006], [0.0001, 0]].map(([r, y]) => new T.Vector2(r, y)), 6);
  A.add(acorn, cell(CLOCK_CELL.wood), { x: 0, y: 0, z: 0.0575 });

  // ponteiros em 04:44 e o tampão do eixo
  const angles = handAngles(CLOCK_TIME.hour, CLOCK_TIME.minute);
  A.add(handGeometry(T, "hour"), cell(CLOCK_CELL.black), { x: 0, y: H.cy, z: CLOCK.hand.z[0], rz: handRotation(angles.hour) });
  A.add(handGeometry(T, "minute"), cell(CLOCK_CELL.black), { x: 0, y: H.cy, z: CLOCK.hand.z[1], rz: handRotation(angles.minute) });
  const capGeo = new T.CylinderGeometry(0.0075, 0.0075, 0.004, 8);
  capGeo.rotateX(Math.PI / 2);
  A.add(capGeo, cell(CLOCK_CELL.brass), { x: 0, y: H.cy, z: 0.1195 });
  const body = m.mesh(m.own(A.build()), woodMat, root, 0, 0, 0, { name: "relogio-corpo", cast: false });

  // mostrador: o disco no fundo do rebaixo
  const dialGeo = new T.CircleGeometry(CLOCK_DIAL.radius + 0.0005, CLOCK_DIAL_SIDES);
  const dialMat = kit.phong({ map: m.tex("relogio-mostrador", drawClockDial, 256), shininess: 38, specular: 0x2a2822 });
  const dial = m.mesh(dialGeo, dialMat, root, 0, H.cy, CLOCK.dialZ, { name: "relogio-mostrador", cast: false });

  // pêndulo: haste fina, a lente de latão e o gancho de suspensão; o pivô fica no alto da caixa
  const P = CLOCK.pendulum;
  const pendulum = new T.Group();
  pendulum.name = "relogio-pendulo";
  pendulum.userData.dynamic = true;
  pendulum.position.set(0, P.pivotY, P.pivotZ);
  root.add(pendulum);
  const PA = createAssembly(T);
  PA.add(new T.CylinderGeometry(0.0018, 0.0018, P.rod, 4, 1, true), cell(CLOCK_CELL.brass), { y: -P.rod / 2 });
  const bob = new T.LatheGeometry([[0.0001, -0.0035], [0.026, -0.0035], [0.04, -0.001], [0.04, 0.001], [0.026, 0.0035], [0.0001, 0.0035]].map(([r, y]) => new T.Vector2(r, y)), 8);
  bob.rotateX(Math.PI / 2);
  PA.add(bob, cell(CLOCK_CELL.brass), { y: -P.rod - 0.002 });
  PA.add(chamferBox(T, 0.012, 0.014, 0.003, { seg: 1, uv: { mode: "face" } }), cell(CLOCK_CELL.brass), { y: -0.002 });
  const pendulumMesh = m.mesh(m.own(PA.build()), woodMat, pendulum, 0, 0, 0, { name: "relogio-pendulo-malha", cast: false });

  // portinhola: dobradiça na esquerda; folha com a abertura oval, o puxador, o escudo da fechadura e duas dobradiças de latão
  const D = CLOCK.door;
  const door = new T.Group();
  door.name = "relogio-portinhola";
  door.userData.dynamic = true;
  door.position.set(-D.w / 2, CLOCK.opening.y0 + 0.0015, B.d - 0.005);
  root.add(door);
  const DA = createAssembly(T);
  const leaf = extruded(T, [[0, 0], [D.w, 0], [D.w, D.h], [0, D.h]], [circle(D.w / 2, D.h / 2, 0.068, 0.112, 14)], D.t, { x: 0, y: 0, w: D.w, h: D.h });
  leaf.translate(0, 0, -D.t / 2);
  DA.add(leaf, cell(CLOCK_CELL.wood));
  const knob = new T.LatheGeometry([[0.0001, 0], [0.008, 0], [0.0045, 0.008], [0.0001, 0.011]].map(([r, y]) => new T.Vector2(r, y)), 6);
  knob.rotateX(Math.PI / 2);
  DA.add(knob, cell(CLOCK_CELL.brass), { x: D.w - 0.017, y: D.h / 2, z: D.t / 2 });
  DA.add(chamferBox(T, 0.012, 0.028, 0.002, { seg: 1, uv: { mode: "face" } }), cell(CLOCK_CELL.brass), { x: D.w - 0.017, y: D.h / 2 - 0.03, z: D.t / 2 + 0.001 });
  for (const y of [0.04, D.h - 0.04]) DA.add(chamferBox(T, 0.034, 0.012, 0.002, { seg: 1, uv: { mode: "face" } }), cell(CLOCK_CELL.brass), { x: 0.017, y, z: D.t / 2 + 0.001 });
  const doorMesh = m.mesh(m.own(DA.build()), woodMat, door, 0, 0, 0, { name: "relogio-portinhola-malha", cast: false });

  return { root, body, dial, pendulum, pendulumMesh, door, doorMesh };
}
