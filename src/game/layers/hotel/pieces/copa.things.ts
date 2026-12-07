import type * as THREE from "three";
import { mulberry } from "../../../render/paint";
import { mergeGeometries } from "../../../render/slab";
import { unitNormals, uvByRadius, type CopaTools, type V2, type V3 } from "./copa.kit";
import { canisterDraw, drawCalendar, drawCoffeeTin, drawFeedLid, drawFilterCloth } from "./copa.textures";

/**
 * Os utensílios da copa (F3, 06/12), cada um com a base em y = 0 e a frente para +z. Torneados de 40–72 gomos com
 * espessura de parede (o perfil sobe por fora e desce por dentro), alças e bicos por tubo, amassados e gastos onde o
 * uso pede.
 */

/** Amassa um torneado: empurra para dentro os vértices perto de `at` (marca de pancada na chaleira). */
function dent(geo: THREE.BufferGeometry, at: V3, radius: number, depth: number): void {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const dx = p.getX(i) - at[0];
    const dy = p.getY(i) - at[1];
    const dz = p.getZ(i) - at[2];
    const d = Math.hypot(dx, dy, dz);
    if (d >= radius) continue;
    const k = depth * (1 - d / radius) ** 2;
    const l = Math.hypot(p.getX(i), p.getZ(i)) || 1;
    p.setX(i, p.getX(i) - (p.getX(i) / l) * k);
    p.setZ(i, p.getZ(i) - (p.getZ(i) / l) * k);
  }
  geo.computeVertexNormals();
  unitNormals(geo);
}

/** A uv.y dos torneados pela altura (a faixa azul do esmalte cai na boca, como na caneca da prova). */
function uvByHeight(geo: THREE.BufferGeometry, h: number): void {
  const p = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setY(i, Math.min(1, Math.max(0, p.getY(i) / h)));
}

/**
 * Perfil de um vaso de parede `wall`: a curva de fora (pontos de controle `[raio, altura]`, de baixo para cima) é
 * amostrada por Catmull-Rom (8 por trecho), volta por dentro afastada da parede e fecha o fundo. Para o `lathe`.
 */
function vessel(outer: readonly V2[], wall: number, per = 3): V2[] {
  const pts: [number, number][] = [];
  for (let k = 0; k < outer.length - 1; k++) {
    const p0 = outer[Math.max(0, k - 1)];
    const p1 = outer[k];
    const p2 = outer[k + 1];
    const p3 = outer[Math.min(outer.length - 1, k + 2)];
    for (let i = 0; i < per; i++) {
      const u = i / per;
      const u2 = u * u;
      const u3 = u2 * u;
      const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * u + (2 * a - 5 * b + 4 * c - d) * u2 + (-a + 3 * b - 3 * c + d) * u3);
      pts.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  const last = outer[outer.length - 1];
  pts.push([last[0], last[1]]);
  const y0 = outer[0][1];
  const top = last[1];
  const inner = pts
    .slice()
    .reverse()
    .filter(([, y]) => y > y0 + wall && y < top - 0.001)
    .map(([r, y]) => [Math.max(0.001, r - wall), y] as [number, number]);
  return [[0, y0], ...pts, [last[0] - wall * 0.6, top + 0.002], ...inner, [0, y0 + wall]];
}

/* ------------------------------------------------------------------ chaleira, bule e coador */

/** Chaleira de alumínio batido: bojo amassado de um lado, o fundo queimado de fogo, bico, alça de arame com o cabo de baquelite, tampa com o pegador. */
export function buildKettle(t: CopaTools): { root: THREE.Group; lid: THREE.Group } {
  const { T, mats } = t;
  const root = new T.Group();
  root.name = "chaleira";
  const soot = t.mats.painted(
    "chaleira-fuligem",
    (g, w, h) => {
      const grd = g.createLinearGradient(0, h, 0, 0);
      grd.addColorStop(0, "#1a1714");
      grd.addColorStop(0.12, "#5a5550");
      grd.addColorStop(0.3, "#c9c9c4");
      grd.addColorStop(1, "#d6d6d0");
      g.fillStyle = grd;
      g.fillRect(0, 0, w, h);
      const r = mulberry(51);
      for (let i = 0; i < 160; i++) {
        g.fillStyle = `rgba(40,36,30,${r() * 0.2})`;
        g.fillRect(r() * w, r() * h, 1 + r() * 4, 1 + r() * 2);
      }
    },
    256,
    { roughness: 0.38, metalness: 0.85 },
  );
  const body = t.lathe(
    [
      [0, 0.003],
      [0.07, 0.003],
      [0.082, 0.008],
      [0.095, 0.03],
      [0.098, 0.06],
      [0.09, 0.095],
      [0.07, 0.122],
      [0.048, 0.132],
      [0.046, 0.136],
      [0.043, 0.134],
      [0.044, 0.128],
      [0.065, 0.118],
      [0.084, 0.093],
      [0.092, 0.06],
      [0.089, 0.032],
      [0.077, 0.011],
      [0, 0.008],
    ],
    64,
    soot,
    root,
    0,
    0,
    0,
  );
  uvByHeight(body.geometry, 0.136);
  dent(body.geometry, [0.06, 0.07, 0.07], 0.035, 0.008);
  dent(body.geometry, [-0.09, 0.03, -0.02], 0.02, 0.004);
  // bico: tubo que afina, saindo do bojo para cima
  const spout = t.lathe(
    [
      [0.016, 0],
      [0.012, 0.05],
      [0.0085, 0.09],
      [0.0095, 0.093],
      [0.007, 0.092],
      [0.007, 0.05],
      [0.012, 0],
    ],
    20,
    mats.alu,
    root,
    0.075,
    0.045,
    0,
  );
  spout.rotation.z = -0.85;
  // alça de arame com o cabo de baquelite
  for (const s of [-1, 1]) t.cyl(0.006, 0.006, 0.016, 12, mats.alu, root, 0, 0.128, s * 0.05, { rx: s * 0.5 });
  t.tube(
    [
      [0, 0.13, -0.055],
      [0, 0.19, -0.05],
      [0, 0.215, 0],
      [0, 0.19, 0.05],
      [0, 0.13, 0.055],
    ],
    0.0028,
    mats.alu,
    root,
    { seg: 40, radial: 8 },
  );
  t.lathe(
    [
      [0, 0],
      [0.011, 0],
      [0.012, 0.02],
      [0.0115, 0.05],
      [0.01, 0.06],
      [0, 0.06],
    ],
    20,
    mats.bakelite,
    root,
    0,
    0.209,
    -0.03,
    { rx: Math.PI / 2 },
  );
  const lid = t.group(root, 0, 0.13, 0, 0, "chaleira:tampa");
  t.lathe(
    [
      [0, 0.012],
      [0.03, 0.01],
      [0.046, 0.003],
      [0.05, 0],
      [0.047, -0.002],
      [0.03, 0.006],
      [0, 0.009],
    ],
    48,
    mats.alu,
    lid,
    0,
    0,
    0,
  );
  t.lathe(
    [
      [0, 0.01],
      [0.008, 0.01],
      [0.006, 0.018],
      [0.011, 0.025],
      [0, 0.028],
    ],
    20,
    mats.bakelite,
    lid,
    0,
    0,
    0,
  );
  return { root, lid };
}

/** Bule de esmalte (o do café coado): bojo de pera, faixa azul na boca, bico, alça, tampa com botão. */
export function buildCoffeePot(t: CopaTools): { root: THREE.Group; lid: THREE.Group } {
  const { T, mats } = t;
  const root = new T.Group();
  root.name = "bule";
  const H = 0.17;
  // o bojo de pera por curva amostrada (sem quina), parede de 3 mm, boca com o lábio
  const body = t.lathe(
    vessel(
      [
        [0.05, 0],
        [0.064, 0.012],
        [0.071, 0.04],
        [0.072, 0.07],
        [0.066, 0.105],
        [0.055, 0.132],
        [0.048, 0.152],
        [0.05, 0.166],
        [0.053, 0.17],
      ],
      0.003,
      4,
    ),
    56,
    mats.enamelPot,
    root,
    0,
    0,
    0,
  );
  uvByHeight(body.geometry, H);
  const spout = t.lathe(
    [
      [0.014, 0],
      [0.01, 0.05],
      [0.007, 0.08],
      [0.008, 0.083],
      [0.006, 0.082],
      [0.0055, 0.05],
      [0.01, 0],
    ],
    20,
    mats.enamelPot,
    root,
    0.06,
    0.06,
    0,
  );
  spout.rotation.z = -0.7;
  t.tube(
    [
      [-0.058, 0.135, 0],
      [-0.09, 0.13, 0],
      [-0.1, 0.09, 0],
      [-0.085, 0.045, 0],
      [-0.066, 0.035, 0],
    ],
    0.0065,
    mats.enamelPot,
    root,
    { seg: 32, radial: 12 },
  ).scale.z = 1.4;
  const lid = t.group(root, 0, 0.165, 0, 0, "bule:tampa");
  t.lathe(
    [
      [0, 0.012],
      [0.03, 0.01],
      [0.048, 0.002],
      [0.05, 0],
      [0.045, -0.006],
      [0.043, -0.004],
      [0.03, 0.005],
      [0, 0.008],
    ],
    48,
    mats.enamelPot,
    lid,
    0,
    0,
    0,
  );
  t.m.mesh(new T.SphereGeometry(0.009, 16, 10), mats.enamelPot, lid, 0, 0.016, 0, {});
  return { root, lid };
}

/**
 * Coador de pano de cabo: aro de arame com o cabo de madeira, o saco de algodão tingido de café caído para dentro (o
 * pó de ontem ainda no fundo), pingando no bule.
 */
export function buildClothFilter(t: CopaTools): THREE.Group {
  const { T, mats } = t;
  const root = new T.Group();
  root.name = "coador";
  const R = 0.055;
  t.m.mesh(new T.TorusGeometry(R, 0.0025, 8, 48).rotateX(Math.PI / 2), mats.alu, root, 0, 0, 0, {});
  t.cyl(0.003, 0.003, 0.04, 8, mats.alu, root, R + 0.02, 0, 0, { rz: Math.PI / 2 });
  t.lathe(
    [
      [0, 0],
      [0.011, 0],
      [0.012, 0.012],
      [0.011, 0.09],
      [0.008, 0.1],
      [0, 0.1],
    ],
    20,
    mats.woodHandle,
    root,
    R + 0.04,
    0,
    0,
    { rz: -Math.PI / 2 },
  );
  const cloth = t.mats.painted("coador-pano", drawFilterCloth, 256, { roughness: 0.98, side: 2 });
  const r = mulberry(73);
  const bag = t.lathe(
    [
      [R + 0.004, 0.004],
      [R - 0.001, 0],
      [0.05, -0.04],
      [0.04, -0.08],
      [0.025, -0.11],
      [0.006, -0.125],
      [0, -0.126],
      [0, -0.123],
      [0.005, -0.121],
      [0.023, -0.106],
      [0.037, -0.077],
      [0.047, -0.039],
      [R - 0.004, 0.001],
    ],
    48,
    cloth,
    root,
    0,
    0,
    0,
  );
  // o pano não é um cone perfeito: dobras e o fundo caído para um lado
  const p = bag.geometry.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    if (y > -0.005) continue;
    const a = Math.atan2(p.getZ(i), p.getX(i));
    const k = 1 + Math.sin(a * 6 + r() * 0.2) * 0.06 * Math.min(1, -y * 12);
    p.setX(i, p.getX(i) * k + -y * 0.12);
    p.setZ(i, p.getZ(i) * k);
  }
  uvByHeight(bag.geometry, 1);
  for (let i = 0; i < p.count; i++) bag.geometry.attributes.uv.setY(i, Math.min(1, -p.getY(i) / 0.126));
  bag.geometry.computeVertexNormals();
  unitNormals(bag.geometry);
  // a borra no fundo
  t.m.mesh(new T.SphereGeometry(0.03, 20, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), mats.grounds, root, 0.008, -0.087, 0, {}).scale.y = 0.6;
  return root;
}

/* ------------------------------------------------------------------ latas */

/** Lata de folha com friso enrolado em cima e embaixo (torneado com espessura). */
function tinBody(t: CopaTools, r: number, h: number, mat: THREE.Material, parent: THREE.Object3D): THREE.Mesh {
  const body = t.lathe(
    [
      [0, 0.002],
      [r - 0.004, 0.002],
      [r - 0.002, 0],
      [r + 0.0015, 0.002],
      [r + 0.0015, 0.006],
      [r, 0.008],
      [r, h - 0.008],
      [r + 0.0015, h - 0.006],
      [r + 0.0015, h - 0.001],
      [r - 0.001, h],
      [r - 0.0025, h - 0.002],
      [r - 0.0025, 0.006],
      [0, 0.005],
    ],
    56,
    mat,
    parent,
    0,
    0,
    0,
  );
  uvByHeight(body.geometry, h);
  return body;
}

/** Tampa de lata (aba que encaixa por fora). */
function tinLid(t: CopaTools, r: number, mat: THREE.Material, parent: THREE.Object3D): THREE.Mesh {
  return t.lathe(
    [
      [0, 0.014],
      [r * 0.6, 0.0145],
      [r + 0.003, 0.012],
      [r + 0.004, 0.009],
      [r + 0.004, 0],
      [r + 0.002, 0],
      [r + 0.002, 0.01],
      [0, 0.012],
    ],
    56,
    mat,
    parent,
    0,
    0,
    0,
  );
}

/**
 * A lata de pó de café, aberta: a tampa encostada nela, a colher de alumínio enfiada no pó (que está a dois dedos da
 * boca), um pouco de pó derramado no tampo.
 */
export function buildCoffeeTin(t: CopaTools): { root: THREE.Group; lid: THREE.Group; spoon: THREE.Group; powder: THREE.Mesh } {
  const { T, mats } = t;
  const root = new T.Group();
  root.name = "lata-cafe";
  const R = 0.055;
  const H = 0.14;
  const label = t.mats.painted("lata-cafe", drawCoffeeTin, 512, { roughness: 0.4, metalness: 0.55 });
  tinBody(t, R, H, label, root);
  const powder = t.lathe(
    [
      [0, 0.118],
      [0.02, 0.119],
      [R - 0.0045, 0.112],
      [R - 0.0045, 0.1],
      [0, 0.1],
    ],
    40,
    mats.grounds,
    root,
    0,
    0,
    0,
  );
  powder.name = "lata-cafe:po";
  const lid = t.group(root, R + 0.02, 0, 0.0, 0, "lata-cafe:tampa");
  // a tampa ficou emborcada no tampo, de boca para cima, um pouco inclinada sobre o friso
  const lidMesh = tinLid(t, R, label, lid);
  lidMesh.rotation.set(Math.PI, 0, 0.05);
  lidMesh.position.set(0.03, 0.0155, 0.02);
  const spoon = t.group(root, 0, 0.112, 0, 0.5, "lata-cafe:colher");
  t.rbox(0.008, 0.003, 0.1, 0.0012, mats.alu, spoon, 0, 0.03, -0.035, { rx: -0.6 });
  const bowl = t.m.mesh(new T.SphereGeometry(0.016, 20, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), mats.alu, spoon, 0, 0.0, 0.012, {});
  bowl.scale.set(0.8, 0.5, 1.15);
  // pó derramado no tampo: um montinho de 2 mm e os grãos espalhados em volta, ralos na borda
  const rr = mulberry(37);
  t.m.mesh(new T.SphereGeometry(0.012, 16, 6), mats.grounds, root, 0.052, 0, 0.068, { cast: false }).scale.set(1.3, 0.16, 0.9);
  // os grãos numa malha só (uma chamada de desenho)
  const grain = new T.SphereGeometry(0.0016, 5, 3);
  const parts = Array.from({ length: 46 }, () => {
    const a = rr() * Math.PI * 2;
    const d = 0.008 + rr() ** 1.6 * 0.045;
    const matrix = new T.Matrix4().compose(new T.Vector3(0.052 + Math.cos(a) * d * 1.4, 0, 0.068 + Math.sin(a) * d), new T.Quaternion(), new T.Vector3(0.6 + rr(), 0.5, 0.6 + rr()));
    return { geo: grain, matrix };
  });
  t.m.mesh(mergeGeometries(T, parts), mats.grounds, root, 0, 0, 0, { cast: false });
  grain.dispose();
  return { root, lid, spoon, powder };
}

/** Lata de mantimento (açúcar, arroz) do mesmo jogo de latas pintadas. */
export function buildCanister(t: CopaTools, word: string, r: number, h: number, band: string): THREE.Group {
  const root = new t.T.Group();
  root.name = `lata-${word.toLowerCase()}`;
  const label = t.mats.painted(`lata-${word.toLowerCase()}`, canisterDraw(word, band), 512, { roughness: 0.45, metalness: 0.45 });
  tinBody(t, r, h, label, root);
  const lid = tinLid(t, r, label, root);
  lid.position.y = h - 0.008;
  return root;
}

/* ------------------------------------------------------------------ canecas, escorredor, garrafa */

/** O perfil da caneca de esmalte da prova (`antessala-hd/scene.js`), com a parede de verdade e a borda enrolada. */
const MUG: V2[] = [
  [0, 0.004],
  [0.033, 0.004],
  [0.036, 0],
  [0.0405, 0.001],
  [0.0425, 0.006],
  [0.0432, 0.04],
  [0.0442, 0.088],
  [0.0452, 0.0935],
  [0.0462, 0.0962],
  [0.0452, 0.0988],
  [0.0428, 0.0985],
  [0.0418, 0.095],
  [0.0408, 0.06],
  [0.0398, 0.012],
  [0.036, 0.0085],
  [0, 0.008],
];

/** Caneca de esmalte com a alça de tubo achatada; `coffee` põe o resto de café no fundo. */
export function buildEnamelMug(t: CopaTools, name: string, coffee = false): THREE.Group {
  const { T, mats } = t;
  const root = new T.Group();
  root.name = name;
  const body = t.lathe(MUG, 64, mats.enamelMug, root, 0, 0, 0);
  uvByHeight(body.geometry, 0.099);
  t.tube(
    [
      [0.042, 0.078, 0],
      [0.058, 0.083, 0],
      [0.072, 0.067, 0],
      [0.071, 0.042, 0],
      [0.059, 0.027, 0],
      [0.042, 0.022, 0],
    ],
    0.0056,
    mats.enamelMug,
    root,
    { seg: 40, radial: 14 },
  ).scale.z = 1.5;
  if (coffee) t.lathe([[0, 0.014], [0.039, 0.014], [0.0398, 0.012], [0, 0.0105]], 40, mats.coffee, root, 0, 0, 0, { cast: false });
  return root;
}

/** Escorredor de arame sobre a bandeja de inox, com um prato em pé. */
export function buildDishRack(t: CopaTools): THREE.Group {
  const { T, mats } = t;
  const root = new T.Group();
  root.name = "escorredor";
  const W = 0.36;
  const D = 0.26;
  const tray = t.kit.surface("hotel:copa:bandeja", { color: 0x8a8e88, roughness: 0.5 });
  t.rbox(W + 0.02, 0.012, D + 0.02, 0.005, tray, root, 0, 0.006, 0, {});
  t.rbox(W + 0.03, 0.016, 0.006, 0.003, tray, root, 0, 0.012, (D + 0.02) / 2, {});
  const wire = mats.chrome;
  const yb = 0.03;
  // grade do fundo
  for (let i = 0; i <= 6; i++) t.cyl(0.0022, 0.0022, D, 6, wire, root, -W / 2 + (W * i) / 6, yb, 0, { rx: Math.PI / 2 });
  for (const z of [-D / 2, 0, D / 2]) t.cyl(0.0022, 0.0022, W, 6, wire, root, 0, yb, z, { rz: Math.PI / 2 });
  // pés
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) t.cyl(0.0022, 0.0022, yb - 0.012, 6, wire, root, sx * W * 0.45, 0.012 + (yb - 0.012) / 2, sz * D * 0.45);
  // aros dos lados e os dentes dos pratos
  for (const s of [-1, 1]) {
    t.tube(
      [
        [-W / 2, yb, s * D / 2],
        [-W / 2, 0.12, s * D / 2],
        [W / 2, 0.12, s * D / 2],
        [W / 2, yb, s * D / 2],
      ],
      0.0022,
      wire,
      root,
      { seg: 32, radial: 6 },
    );
  }
  for (let i = 0; i < 8; i++) t.cyl(0.002, 0.002, 0.09, 6, wire, root, -W / 2 + 0.03 + i * 0.04, yb + 0.045, -D / 2 + 0.05);
  // o prato em pé entre os dentes
  const plate = t.lathe(
    [
      [0, 0],
      [0.06, 0],
      [0.065, 0.004],
      [0.1, 0.016],
      [0.108, 0.022],
      [0.104, 0.024],
      [0.095, 0.018],
      [0.06, 0.007],
      [0, 0.006],
    ],
    48,
    mats.enamelMug,
    root,
    -0.04,
    yb + 0.105,
    -D / 2 + 0.07,
  );
  uvByRadius(plate.geometry, 0.108);
  plate.rotation.x = Math.PI / 2 - 0.15;
  return root;
}

/** Garrafa térmica de rosca (vermelha, tampa-copo branca), com o desgaste no plástico onde se segura. */
export function buildThermos(t: CopaTools): THREE.Group {
  const { mats } = t;
  const root = new t.T.Group();
  root.name = "garrafa-termica";
  t.lathe(
    [
      [0, 0],
      [0.05, 0],
      [0.055, 0.008],
      [0.056, 0.2],
      [0.05, 0.225],
      [0.035, 0.24],
      [0, 0.24],
    ],
    48,
    mats.plasticRed,
    root,
    0,
    0,
    0,
  );
  t.lathe(
    [
      [0, 0.235],
      [0.04, 0.235],
      [0.042, 0.29],
      [0.036, 0.3],
      [0, 0.302],
    ],
    48,
    t.kit.surface("hotel:copa:plastico-branco", { color: 0xe2dccb, roughness: 0.5 }),
    root,
    0,
    0,
    0,
  );
  t.tube(
    [
      [0.056, 0.17, 0],
      [0.085, 0.16, 0],
      [0.09, 0.1, 0],
      [0.078, 0.05, 0],
      [0.056, 0.045, 0],
    ],
    0.008,
    mats.plasticRed,
    root,
    { seg: 32, radial: 10 },
  ).scale.z = 1.6;
  return root;
}

/* ------------------------------------------------------------------ fogo: isqueiro e acendedor */

/** Isqueiro de plástico (o do Vigia), deitado: corpo oval amarelo, capa de metal, a rodinha, o botão do gás. */
export function buildLighter(t: CopaTools): THREE.Group {
  const { mats } = t;
  const root = new t.T.Group();
  root.name = "isqueiro";
  // deitado no tampo: o comprimento (8 cm) vai em x
  const body = t.rbox(0.068, 0.014, 0.025, 0.0065, mats.plasticYellow, root, 0, 0.0072, 0, { soft: true });
  body.name = "isqueiro:corpo";
  t.rbox(0.014, 0.0128, 0.022, 0.003, mats.chrome, root, 0.039, 0.0072, 0, {});
  t.cyl(0.0045, 0.0045, 0.007, 16, t.kit.surface("hotel:copa:rodinha", { color: 0x5a5a58, roughness: 0.6, metalness: 0.9 }), root, 0.044, 0.0072, 0, { rx: Math.PI / 2 });
  const button = t.rbox(0.01, 0.009, 0.014, 0.0025, mats.bakelite, root, 0.035, 0.0072, 0, {});
  button.name = "isqueiro:botao";
  return root;
}

/** Acendedor de fogão de faísca (de pistola): cabo vermelho, gatilho, cano de metal; pendurado pelo furo do cabo. */
export function buildSparkLighter(t: CopaTools): { root: THREE.Group; trigger: THREE.Group } {
  const { mats } = t;
  const root = new t.T.Group();
  root.name = "acendedor";
  // pendurado: o cano aponta para baixo
  t.rbox(0.03, 0.1, 0.02, 0.009, mats.plasticRed, root, 0, -0.05, 0, { soft: true });
  t.m.mesh(new t.T.TorusGeometry(0.006, 0.0025, 8, 16), mats.plasticRed, root, 0, -0.002, 0, {});
  const trigger = t.group(root, 0.012, -0.075, 0, 0, "acendedor:gatilho");
  t.rbox(0.012, 0.035, 0.012, 0.004, mats.plasticRed, trigger, 0.006, 0, 0, {});
  t.cyl(0.0045, 0.0045, 0.2, 16, mats.steel, root, -0.004, -0.2, 0);
  t.cyl(0.006, 0.006, 0.012, 16, mats.chrome, root, -0.004, -0.103, 0);
  trigger.userData.dynamic = true;
  return { root, trigger };
}

/* ------------------------------------------------------------------ o filtro de barro */

/**
 * Filtro de barro de duas talhas no banquinho de madeira: a talha de cima com a tampa (o copo de alumínio emborcado
 * em cima), a de baixo com a torneirinha de latão; a mancha de umidade escura no barro, a poça seca no banquinho.
 */
export function buildClayFilter(t: CopaTools, tapAngle = 0): { root: THREE.Group; tap: THREE.Group; standTop: number } {
  const { T, mats } = t;
  const root = new T.Group();
  root.name = "filtro";
  // banquinho: tampo, travessas, quatro pés
  const sw = 0.38;
  const sh = 0.62;
  t.rbox(sw, 0.03, sw, 0.006, mats.woodRaw, root, 0, sh - 0.015, 0, { maxCell: 0.2 });
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const leg = t.rbox(0.04, sh - 0.03, 0.04, 0.006, mats.woodRaw, root, sx * (sw / 2 - 0.03), (sh - 0.03) / 2, sz * (sw / 2 - 0.03), {});
      leg.rotation.set(sz * 0.03, 0, -sx * 0.03);
    }
  for (const s of [-1, 1]) {
    t.rbox(sw - 0.1, 0.05, 0.02, 0.004, mats.woodRaw, root, 0, sh - 0.06, s * (sw / 2 - 0.03), {});
    t.rbox(0.02, 0.05, sw - 0.1, 0.004, mats.woodRaw, root, s * (sw / 2 - 0.03), sh - 0.06, 0, {});
    t.rbox(sw - 0.06, 0.025, 0.025, 0.004, mats.woodRaw, root, 0, 0.14, s * (sw / 2 - 0.03), {});
  }
  // talha de baixo (com a torneira) e a de cima (com a tampa): o bojo é uma curva amostrada (sem trecho reto), parede
  // de 9 mm, boca com o lábio virado; o barro sua embaixo (a umidade está na textura, pela altura)
  const lower = t.lathe(
    vessel(
      [
        [0.1, 0],
        [0.13, 0.03],
        [0.148, 0.09],
        [0.152, 0.15],
        [0.146, 0.21],
        [0.13, 0.26],
        [0.115, 0.288],
        [0.119, 0.3],
      ],
      0.009,
    ),
    48,
    mats.clay,
    root,
    0,
    sh,
    0,
  );
  uvByHeight(lower.geometry, 0.3);
  lower.name = "filtro:talha-baixo";
  const upper = t.lathe(
    vessel(
      [
        [0.06, 0.28],
        [0.1, 0.297],
        [0.13, 0.33],
        [0.144, 0.38],
        [0.146, 0.44],
        [0.138, 0.5],
        [0.128, 0.528],
        [0.131, 0.54],
      ],
      0.009,
    ),
    48,
    mats.clay,
    root,
    0,
    sh,
    0,
  );
  uvByHeight(upper.geometry, 0.6);
  upper.name = "filtro:talha-cima";
  // o pingo da torneira no banquinho: a mancha de água no tampo
  t.m.mesh(new T.SphereGeometry(0.03, 24, 6), t.kit.surface("hotel:copa:madeira-molhada", { color: 0x2a1a10, roughness: 0.3, transparent: true, opacity: 0.6 }), root, 0.02, sh, 0.16, { cast: false }).scale.set(1.3, 0.04, 0.8);
  // tampa com o pegador
  t.lathe(
    [
      [0, 0.565],
      [0.025, 0.565],
      [0.03, 0.555],
      [0.1, 0.545],
      [0.135, 0.535],
      [0.135, 0.528],
      [0.12, 0.53],
      [0, 0.54],
    ],
    56,
    mats.clay,
    root,
    0,
    sh,
    0,
  );
  t.lathe(
    [
      [0, 0.565],
      [0.018, 0.565],
      [0.014, 0.58],
      [0.022, 0.59],
      [0, 0.595],
    ],
    24,
    mats.clay,
    root,
    0,
    sh,
    0,
  );
  // o copo de alumínio emborcado em cima da tampa
  t.lathe(
    [
      [0, 0.1],
      [0.034, 0.1],
      [0.036, 0.098],
      [0.03, 0],
      [0.027, 0],
      [0.032, 0.096],
      [0, 0.096],
    ],
    40,
    mats.alu,
    root,
    0.05,
    sh + 0.548 + 0.1,
    0.02,
    { rx: Math.PI },
  );
  // a torneirinha de latão na talha de baixo (frente +z)
  // a torneira gira em volta da talha (aponta para quem usa), o banquinho fica alinhado às paredes
  const turn = t.group(root, 0, 0, 0, tapAngle);
  const tap = t.group(turn, 0, sh + 0.05, 0.142, 0, "filtro:torneira");
  t.cyl(0.009, 0.011, 0.03, 20, mats.brass, tap, 0, 0, 0.012, { rx: Math.PI / 2 });
  t.tube(
    [
      [0, 0, 0.025],
      [0, -0.004, 0.04],
      [0, -0.02, 0.048],
    ],
    0.005,
    mats.brass,
    tap,
    { seg: 16, radial: 10 },
  );
  const key = t.group(tap, 0, 0.012, 0.03, 0, "filtro:torneira-chave");
  t.rbox(0.03, 0.006, 0.008, 0.003, mats.brass, key, 0, 0.004, 0, {});
  key.userData.dynamic = true;
  return { root, tap, standTop: sh };
}

/* ------------------------------------------------------------------ pano, resto de uso */

/**
 * Pano de prato pendurado num cano horizontal (o puxador do forno), dobrado em três no comprimento antes de pendurar
 * (a borda mostra as camadas): passa por cima do cano, o lado da frente mais comprido; pregas verticais que nascem no
 * cano e abrem para baixo, a ponta da frente torta. Referencial do cano: eixo em x, centro na origem.
 */
export function buildDishTowel(t: CopaTools, width: number, barR: number): THREE.Mesh {
  const r = mulberry(97);
  const phase = Array.from({ length: 3 }, () => r() * 6);
  const front = 0.3;
  const back = 0.21;
  const R = barR + 0.004;
  const total = front + back + Math.PI * R;
  const towel = t.sheet(
    (u, v) => {
      const s = v * total;
      let y: number;
      let z: number;
      if (s < back) {
        y = -back + s;
        z = -R;
      } else if (s < back + Math.PI * R) {
        const a = (s - back) / R;
        y = Math.sin(a) * R;
        z = -Math.cos(a) * R;
      } else {
        y = -(s - back - Math.PI * R);
        z = R;
      }
      const tip = Math.min(1, Math.max(0, -y) / front);
      const side = z > 0 ? 1 : -1;
      // abre um pouco para baixo; pregas de até 1,5 cm; a ponta da frente cai torta
      const w = width * (1 + 0.12 * tip);
      const x = (u - 0.5) * w;
      z += side * (Math.sin(u * Math.PI * 5 + phase[0]) * 0.011 + Math.sin(u * Math.PI * 2 + phase[1]) * 0.006) * tip ** 1.3;
      if (side > 0) y += (u - 0.5) * 0.04 * tip ** 2 + Math.sin(u * Math.PI) * 0.008 * tip;
      return [x, y, z];
    },
    24,
    44,
    0.004,
    t.mats.towel,
    new t.T.Group(),
    { cast: true },
  );
  towel.removeFromParent();
  towel.name = "pano-prato";
  return towel;
}

/** Sabão em barra gasto e a bucha amarela, na beira da cuba. */
export function buildSoap(t: CopaTools): THREE.Group {
  const root = new t.T.Group();
  root.name = "sabao-bucha";
  t.rbox(0.075, 0.022, 0.045, 0.01, t.mats.soap, root, 0, 0.011, 0, { soft: true });
  const sponge = t.rbox(0.09, 0.028, 0.06, 0.008, t.mats.sponge, root, 0.02, 0.014, 0.065, { soft: true });
  sponge.rotation.y = 0.4;
  t.rbox(0.088, 0.008, 0.058, 0.003, t.mats.plasticGreen, root, 0.02, 0.031, 0.065, { ry: 0.4 });
  return root;
}

/** Calendário de folhinha num prego: o bloco de folhas, a de cima com a ponta virada. */
export function buildCalendar(t: CopaTools): THREE.Group {
  const root = new t.T.Group();
  root.name = "calendario";
  const paper = t.mats.painted("calendario", drawCalendar, 512, { roughness: 0.9 });
  t.rbox(0.3, 0.42, 0.006, 0.002, t.mats.paper, root, 0, 0, -0.003, {});
  t.rbox(0.296, 0.415, 0.002, 0.0008, paper, root, 0, 0.002, 0.0012, {});
  t.cyl(0.002, 0.002, 0.02, 8, t.mats.iron, root, 0, 0.19, 0.002, { rx: Math.PI / 2 });
  return root;
}

/** Lâmpada nua no teto: o fio torcido, o soquete de baquelite, a lâmpada incandescente acesa. */
export function buildBareBulb(t: CopaTools, drop: number): THREE.Group {
  const root = new t.T.Group();
  root.name = "lampada-copa";
  t.lathe(
    [
      [0, 0],
      [0.035, 0],
      [0.035, -0.012],
      [0, -0.012],
    ],
    32,
    t.mats.bakelite,
    root,
    0,
    0,
    0,
  );
  t.cyl(0.003, 0.003, drop, 8, t.mats.bakelite, root, 0, -drop / 2, 0);
  t.lathe(
    [
      [0, 0],
      [0.017, 0],
      [0.019, -0.01],
      [0.019, -0.05],
      [0.016, -0.055],
      [0, -0.056],
    ],
    32,
    t.mats.bakelite,
    root,
    0,
    -drop,
    0,
  );
  const bulb = t.lathe(
    [
      [0.012, -0.055],
      [0.014, -0.07],
      [0.03, -0.1],
      [0.032, -0.125],
      [0.024, -0.148],
      [0, -0.155],
    ],
    40,
    t.mats.bulb,
    root,
    0,
    -drop,
    0,
    { cast: false, recv: false },
  );
  bulb.name = "lampada-copa:bulbo";
  bulb.userData.lit = false;
  return root;
}

/** Lanterna grande de pilha (a do plantão) pendurada pela alça num prego. */
export function buildFlashlight(t: CopaTools): THREE.Group {
  const { T, mats } = t;
  const root = new T.Group();
  root.name = "lanterna";
  // o corpo vertical, a cabeça para baixo
  t.lathe(
    [
      [0, 0],
      [0.024, 0],
      [0.026, 0.005],
      [0.026, 0.17],
      [0.03, 0.19],
      [0.042, 0.23],
      [0.044, 0.25],
      [0, 0.25],
    ],
    40,
    t.kit.surface("hotel:copa:lanterna", { color: 0x2a2a2c, roughness: 0.4, metalness: 0.4 }),
    root,
    0,
    0,
    0,
    { rx: Math.PI },
  );
  t.lathe(
    [
      [0, -0.252],
      [0.04, -0.252],
      [0.04, -0.248],
      [0, -0.248],
    ],
    32,
    mats.glass,
    root,
    0,
    0,
    0,
    { cast: false },
  );
  t.rbox(0.014, 0.03, 0.01, 0.004, mats.chrome, root, 0, -0.09, 0.026, {});
  t.tube(
    [
      [0, 0.0, 0.0],
      [0, 0.05, 0.02],
      [0, 0.08, 0.0],
    ],
    0.003,
    t.kit.surface("hotel:copa:alca", { color: 0x1a1a1a, roughness: 0.9 }),
    root,
    { seg: 16, radial: 6 },
  );
  return root;
}

/** Pote de ração do Vigia: balde de plástico com alça e rótulo, a tampa "hoje" mal encaixada, grãos caídos no chão. */
export function buildFeedPot(t: CopaTools): THREE.Group {
  const { T } = t;
  const root = new T.Group();
  root.name = "pote-racao";
  const label = t.mats.painted(
    "pote-racao",
    (g, w, h) => {
      g.fillStyle = "#6e8264";
      g.fillRect(0, 0, w, h);
      g.fillStyle = "#e7dcc0";
      g.fillRect(w * 0.05, h * 0.35, w * 0.35, h * 0.35);
      g.fillStyle = "#8a2a1a";
      g.font = `bold ${h * 0.12}px Georgia, serif`;
      g.textAlign = "center";
      g.fillText("RAÇÃO", w * 0.225, h * 0.52);
      g.font = `${h * 0.06}px Georgia, serif`;
      g.fillText("cão adulto · 10 kg", w * 0.225, h * 0.62);
      g.fillStyle = "rgba(40,30,20,.25)";
      g.fillRect(0, h * 0.85, w, h * 0.15);
    },
    512,
    { roughness: 0.55 },
  );
  const body = t.lathe(
    [
      [0, 0],
      [0.1, 0],
      [0.103, 0.004],
      [0.11, 0.25],
      [0.116, 0.255],
      [0.116, 0.262],
      [0.106, 0.26],
      [0.1, 0.012],
      [0, 0.01],
    ],
    56,
    label,
    root,
    0,
    0,
    0,
  );
  const p = body.geometry.attributes.position;
  for (let i = 0; i < p.count; i++) body.geometry.attributes.uv.setY(i, Math.min(1, p.getY(i) / 0.262));
  // alça de arame com a pega de plástico
  t.tube(
    [
      [-0.112, 0.22, 0],
      [-0.09, 0.3, 0.0],
      [0, 0.34, 0.0],
      [0.09, 0.3, 0],
      [0.112, 0.22, 0],
    ],
    0.0022,
    t.mats.iron,
    root,
    { seg: 40, radial: 6 },
  );
  // tampa mal encaixada (apoiada num lado)
  const lidMat = t.mats.painted("tampa-racao", drawFeedLid, 256, { roughness: 0.6 });
  const lid = t.lathe(
    [
      [0, 0.016],
      [0.118, 0.014],
      [0.12, 0.006],
      [0.118, -0.012],
      [0.113, -0.012],
      [0.114, 0.006],
      [0, 0.008],
    ],
    56,
    lidMat,
    root,
    0.01,
    0.27,
    0,
  );
  lid.rotation.z = -0.07;
  // grãos de ração no chão
  const r = mulberry(61);
  const kibble = new T.SphereGeometry(0.006, 6, 4);
  const brown = t.kit.surface("hotel:copa:racao", { color: 0x6a3e1c, roughness: 0.8 });
  // caem do lado da frente (+z), para a copa; numa malha só
  const bits = Array.from({ length: 9 }, () => {
    const a = 0.5 + r() * (Math.PI - 1);
    const d = 0.14 + r() * 0.1;
    return { geo: kibble, matrix: new T.Matrix4().compose(new T.Vector3(Math.cos(a) * d, 0.003, Math.sin(a) * d), new T.Quaternion(), new T.Vector3(1, 0.55, 1)) };
  });
  t.m.mesh(mergeGeometries(T, bits), brown, root, 0, 0, 0, { cast: false });
  kibble.dispose();
  return root;
}

/** Jornal dobrado em quatro, a folha de cima meio solta. */
export function buildNewspaper(t: CopaTools): THREE.Group {
  const root = new t.T.Group();
  root.name = "jornal";
  const news = t.mats.painted(
    "jornal",
    (g, w, h) => {
      g.fillStyle = "#cfc8b2";
      g.fillRect(0, 0, w, h);
      g.fillStyle = "#1e1c18";
      g.font = `bold ${h * 0.09}px Georgia, serif`;
      g.fillText("CORREIO DO VALE", w * 0.06, h * 0.13);
      g.font = `bold ${h * 0.05}px Georgia, serif`;
      g.fillText("Chuva volta à serra; estrada", w * 0.06, h * 0.25);
      g.fillText("da represa fica fechada", w * 0.06, h * 0.31);
      const r = mulberry(19);
      for (let c = 0; c < 3; c++)
        for (let i = 0; i < 20; i++) {
          g.fillStyle = "rgba(30,28,24,.55)";
          g.fillRect(w * (0.06 + c * 0.31), h * (0.38 + i * 0.03), w * (0.24 + r() * 0.04), h * 0.008);
        }
    },
    512,
    { roughness: 0.95 },
  );
  t.rbox(0.29, 0.008, 0.2, 0.002, t.mats.newsprint, root, 0, 0.004, 0, {});
  const top = t.rbox(0.29, 0.002, 0.2, 0.0008, news, root, 0.006, 0.0095, 0.004, {});
  top.rotation.y = 0.05;
  return root;
}

/** Copo americano com um resto de água. */
export function buildGlass(t: CopaTools): THREE.Group {
  const root = new t.T.Group();
  root.name = "copo";
  const g = t.lathe(
    [
      [0, 0.002],
      [0.026, 0.002],
      [0.028, 0],
      [0.03, 0.04],
      [0.033, 0.06],
      [0.034, 0.088],
      [0.032, 0.088],
      [0.031, 0.06],
      [0.028, 0.04],
      [0.026, 0.008],
      [0, 0.008],
    ],
    40,
    t.mats.glass,
    root,
    0,
    0,
    0,
    { cast: false },
  );
  g.renderOrder = 2;
  t.lathe(
    [
      [0, 0.03],
      [0.0285, 0.03],
      [0.0262, 0.009],
      [0, 0.009],
    ],
    32,
    t.mats.water,
    root,
    0,
    0,
    0,
    { cast: false },
  ).renderOrder = 1;
  return root;
}
