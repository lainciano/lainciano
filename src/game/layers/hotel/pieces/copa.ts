import type * as THREE from "three";
import type { HdKit } from "../../../render/hdKit";
import type { Maker } from "../../../render/kit";
import { type Draw } from "../../../render/paint";
import { COPA, COPA_COUNTER, COPA_FILTER, COPA_TABLE } from "../../antessala/annex";

/**
 * A copa do vigia (T3, ficha de gesto: fez café e saiu sem lavar a segunda caneca). Bancada de madeira na parede leste
 * com o fogareiro de uma boca e a chaleira amassada em cima (apagado), o coador de pano no suporte ainda manchado, a
 * lata de café com a tampa encostada, a caixa de fósforos aberta, a caneca lascada molhada no escorredor; o filtro de
 * barro no canto; a lanterna no prego; o pote de ração com "hoje" a lápis na tampa; o calendário de abril de 2005; a
 * mesinha com o banco. Coordenadas da portaria (a copa está a leste dela).
 */

const TOP = COPA_COUNTER.top;

const drawCalendar: Draw = (g, w, h) => {
  g.fillStyle = "#f1ead6";
  g.fillRect(0, 0, w, h);
  g.fillStyle = "#7a1c18";
  g.fillRect(0, 0, w, h * 0.22);
  g.fillStyle = "#f1ead6";
  g.font = `bold ${h * 0.09}px Georgia, serif`;
  g.textAlign = "center";
  g.fillText("ABRIL  2005", w / 2, h * 0.14);
  g.fillStyle = "#2a2622";
  g.font = `${h * 0.045}px Georgia, serif`;
  ["D", "S", "T", "Q", "Q", "S", "S"].forEach((d, i) => g.fillText(d, ((i + 0.5) / 7) * w, h * 0.3));
  for (let day = 1; day <= 30; day++) {
    const cell = day + 4;
    const col = cell % 7;
    const row = Math.floor(cell / 7);
    g.fillText(String(day), ((col + 0.5) / 7) * w, h * (0.38 + row * 0.11));
  }
  g.fillStyle = "#3a2a1a";
  g.font = `${h * 0.035}px Georgia, serif`;
  g.fillText("Mercearia Santa Rita · Vale das Águas", w / 2, h * 0.96);
};

const drawCoffeeTin: Draw = (g, w, h) => {
  g.fillStyle = "#b0241c";
  g.fillRect(0, 0, w, h);
  g.fillStyle = "#e9d8a0";
  g.fillRect(0, h * 0.32, w, h * 0.36);
  g.fillStyle = "#3a1a10";
  g.font = `bold ${h * 0.18}px Georgia, serif`;
  g.textAlign = "center";
  g.fillText("CAFÉ  SERRA", w / 2, h * 0.56);
};

const drawFeedLid: Draw = (g, w, h) => {
  g.fillStyle = "#c9c2b0";
  g.fillRect(0, 0, w, h);
  g.fillStyle = "#4a4a4a";
  g.font = `italic ${h * 0.3}px "Segoe Script", "Comic Sans MS", cursive`;
  g.textAlign = "center";
  g.fillText("hoje", w / 2, h * 0.6);
};

export type CopaParts = {
  root: THREE.Group;
  kettle: THREE.Group;
  /** A chama do fogareiro (aparece quando acende, T5). */
  flame: THREE.Mesh;
  /** A caneca lascada, molhada no escorredor. */
  wetMug: THREE.Group;
  /** A caneca limpa pendurada (a que se usa para o café e para a água do cachorro, T5). */
  cleanMug: THREE.Group;
  filter: THREE.Group;
  feed: THREE.Group;
  matches: THREE.Group;
  flashlight: THREE.Group;
  coffeeTin: THREE.Group;
};

export function buildCopa(m: Maker, kit: HdKit): CopaParts {
  const { T } = m;
  const S = (key: string, color: number, roughness: number, metalness = 0) => kit.surface(`hotel:copa:${key}`, { color, roughness, metalness });
  const root = new T.Group();
  root.name = "copa-pecas";
  const wood = S("bancada", 0x6a4a2c, 0.6);
  const enamelW = S("esmalte-branco", 0xe8e3d6, 0.25);
  const enamelB = S("esmalte-azul", 0x23395a, 0.25);
  const iron = S("ferro-fogareiro", 0x1f1f20, 0.55, 0.6);
  const alu = S("aluminio", 0xa8a8a4, 0.32, 0.9);
  const clay = S("barro", 0x9a5434, 0.85);
  const cloth = S("pano-coador", 0xd8c9a0, 0.95);

  // --- bancada: tampo sobre dois cavaletes, encostada na parede leste
  const cx = (COPA_COUNTER.x0 + COPA_COUNTER.x1) / 2;
  const cz = (COPA_COUNTER.z0 + COPA_COUNTER.z1) / 2;
  const len = COPA_COUNTER.z1 - COPA_COUNTER.z0;
  const dep = COPA_COUNTER.x1 - COPA_COUNTER.x0;
  m.box(dep, 0.035, len, wood, root, cx, TOP - 0.0175, cz, { chamfer: 0.004 });
  for (const z of [COPA_COUNTER.z0 + 0.12, COPA_COUNTER.z1 - 0.12]) m.box(dep - 0.06, TOP - 0.035, 0.04, wood, root, cx, (TOP - 0.035) / 2, z, { chamfer: 0.004 });
  m.box(0.02, 0.06, len - 0.2, wood, root, COPA_COUNTER.x0 + 0.04, 0.25, cz, {});

  // --- fogareiro de uma boca com a chaleira amassada em cima
  const stove = new T.Group();
  m.box(0.24, 0.07, 0.24, iron, stove, 0, 0.035, 0, { chamfer: 0.01 });
  m.mesh(new T.TorusGeometry(0.06, 0.008, 6, 16).rotateX(Math.PI / 2), iron, stove, 0, 0.075, 0, {});
  const flame = m.mesh(new T.ConeGeometry(0.035, 0.03, 16, 1, true), kit.surface("hotel:copa:chama", { color: 0x000000, emissive: 0x3a6cff, emissiveIntensity: 3, transparent: true, opacity: 0.8, lit: false }), stove, 0, 0.088, 0, { cast: false });
  flame.visible = false;
  stove.position.set(COPA.maxX - 0.22, TOP, 1.25);
  root.add(stove);
  const kettle = new T.Group();
  kettle.name = "chaleira";
  const kettleProfile = [
    [0.001, 0],
    [0.07, 0.002],
    [0.085, 0.03],
    [0.085, 0.09],
    [0.06, 0.12],
    [0.03, 0.13],
    [0.028, 0.14],
    [0.001, 0.14],
  ].map(([x, y]) => new T.Vector2(x, y));
  const body = m.mesh(new T.LatheGeometry(kettleProfile, 28), alu, kettle, 0, 0, 0, {});
  body.scale.set(1, 1, 0.97);
  m.mesh(new T.CylinderGeometry(0.008, 0.012, 0.1, 8).rotateZ(-0.9), alu, kettle, 0.1, 0.09, 0, {});
  m.mesh(new T.TorusGeometry(0.06, 0.006, 6, 16, Math.PI), S("cabo-baquelite", 0x141210, 0.5), kettle, 0, 0.14, 0, {});
  kettle.position.set(COPA.maxX - 0.22, TOP + 0.085, 1.25);
  kettle.rotation.y = 0.6;
  root.add(kettle);

  // --- coador de pano no suporte de arame, manchado, sobre um bule
  const holder = new T.Group();
  m.mesh(new T.CylinderGeometry(0.06, 0.06, 0.22, 10, 1, true), S("arame", 0x2a2a2a, 0.5, 0.8), holder, 0, 0.11, 0, {});
  m.mesh(new T.ConeGeometry(0.055, 0.12, 14, 1, true).rotateX(Math.PI), cloth, holder, 0, 0.18, 0, {});
  m.mesh(new T.CylinderGeometry(0.05, 0.055, 0.12, 18), enamelW, holder, 0, 0.06, 0, {});
  holder.position.set(COPA.maxX - 0.25, TOP, 0.78);
  root.add(holder);

  // --- lata de café com a tampa encostada, colher dentro
  const coffeeTin = new T.Group();
  coffeeTin.name = "lata-cafe";
  const tinMat = kit.surface("hotel:copa:lata-cafe", { roughness: 0.35, metalness: 0.6 });
  tinMat.map = kit.paint("hotel:copa:lata-cafe", drawCoffeeTin, 256, "color");
  m.mesh(new T.CylinderGeometry(0.05, 0.05, 0.13, 24, 1, true), tinMat, coffeeTin, 0, 0.065, 0, {});
  m.mesh(new T.CircleGeometry(0.048, 24).rotateX(-Math.PI / 2), S("po-cafe", 0x2a1608, 0.95), coffeeTin, 0, 0.115, 0, {});
  const lid = m.mesh(new T.CylinderGeometry(0.052, 0.052, 0.012, 24), tinMat, coffeeTin, 0.06, 0.06, 0.02, {});
  lid.rotation.set(0.1, 0, 1.4);
  m.box(0.01, 0.003, 0.12, alu, coffeeTin, 0, 0.12, 0.02, {}).rotation.x = -0.6;
  coffeeTin.position.set(COPA.maxX - 0.25, TOP, 0.55);
  root.add(coffeeTin);

  // --- fósforos abertos e um palito queimado ao lado
  const matches = new T.Group();
  matches.name = "fosforos";
  m.box(0.05, 0.015, 0.035, S("caixa-fosforo", 0x2a4a8a, 0.8), matches, 0, 0.0075, 0, { chamfer: 0.001 });
  m.box(0.042, 0.012, 0.03, S("gaveta-fosforo", 0xcfc4a0, 0.9), matches, 0.022, 0.009, 0, {});
  m.box(0.045, 0.002, 0.002, S("palito", 0x1a1410, 0.9), matches, -0.03, 0.001, 0.04, {}).rotation.y = 0.7;
  matches.position.set(COPA.maxX - 0.3, TOP, 1.5);
  matches.rotation.y = 0.4;
  root.add(matches);

  // --- escorredor com a caneca lascada molhada (de boca para baixo)
  const rack = new T.Group();
  m.box(0.3, 0.015, 0.2, S("escorredor", 0x8a8a86, 0.4, 0.7), rack, 0, 0.0075, 0, {});
  for (let i = 0; i < 6; i++) m.mesh(new T.CylinderGeometry(0.002, 0.002, 0.09, 4), S("escorredor", 0x8a8a86, 0.4, 0.7), rack, -0.12 + i * 0.048, 0.05, -0.08, {});
  rack.position.set(COPA.maxX - 0.24, TOP, 1.75);
  root.add(rack);
  const mug = (lip: boolean) => {
    const g = new T.Group();
    m.mesh(new T.CylinderGeometry(0.042, 0.04, 0.09, 22, 1, true), enamelW, g, 0, 0.045, 0, {});
    m.mesh(new T.TorusGeometry(0.042, 0.0035, 6, 22).rotateX(Math.PI / 2), enamelB, g, 0, 0.09, 0, {});
    m.mesh(new T.CircleGeometry(0.04, 22).rotateX(-Math.PI / 2), enamelW, g, 0, 0.003, 0, {});
    m.mesh(new T.TorusGeometry(0.022, 0.005, 6, 12, Math.PI), enamelW, g, 0.045, 0.05, 0, {}).rotation.z = -Math.PI / 2;
    if (lip) m.mesh(new T.CircleGeometry(0.008, 8), S("lasca", 0x1a1814, 0.6), g, 0, 0.07, 0.0405, {});
    return g;
  };
  const wetMug = mug(true);
  wetMug.name = "caneca-lascada";
  wetMug.position.set(COPA.maxX - 0.22, TOP + 0.1, 1.72);
  wetMug.rotation.x = Math.PI;
  root.add(wetMug);
  const cleanMug = mug(false);
  cleanMug.name = "caneca";
  cleanMug.position.set(COPA.maxX - 0.3, TOP, 1.05);
  cleanMug.rotation.y = 2.1;
  root.add(cleanMug);

  // --- filtro de barro no suporte de madeira
  const filter = new T.Group();
  filter.name = "filtro";
  const fx = (COPA_FILTER.x0 + COPA_FILTER.x1) / 2;
  const fz = (COPA_FILTER.z0 + COPA_FILTER.z1) / 2;
  m.box(0.36, 0.7, 0.36, wood, filter, 0, 0.35, 0, { chamfer: 0.01 });
  const potProfile = [
    [0.001, 0],
    [0.12, 0.01],
    [0.15, 0.12],
    [0.15, 0.3],
    [0.13, 0.36],
    [0.135, 0.5],
    [0.12, 0.56],
    [0.06, 0.6],
    [0.001, 0.62],
  ].map(([x, y]) => new T.Vector2(x, y));
  m.mesh(new T.LatheGeometry(potProfile, 32), clay, filter, 0, 0.7, 0, {});
  m.mesh(new T.CylinderGeometry(0.008, 0.008, 0.05, 8).rotateZ(Math.PI / 2), S("torneira", 0xb08a3a, 0.3, 0.9), filter, -0.16, 0.78, 0, {});
  filter.position.set(fx, 0, fz);
  root.add(filter);

  // --- lanterna grande pendurada num prego (parede sul da copa)
  const flashlight = new T.Group();
  flashlight.name = "lanterna";
  m.mesh(new T.CylinderGeometry(0.022, 0.022, 0.22, 16).rotateX(Math.PI / 2), S("lanterna-corpo", 0x1a1a1a, 0.4, 0.5), flashlight, 0, 0, 0, {});
  m.mesh(new T.CylinderGeometry(0.04, 0.025, 0.06, 18).rotateX(Math.PI / 2), alu, flashlight, 0, 0, 0.13, {});
  flashlight.position.set(COPA.minX + 0.6, 1.45, COPA.maxZ - 0.04);
  flashlight.rotation.x = -Math.PI / 2;
  root.add(flashlight);

  // --- pote de ração com a tampa escrita "hoje" (cheio: ele volta)
  const feed = new T.Group();
  feed.name = "pote-racao";
  m.mesh(new T.CylinderGeometry(0.11, 0.1, 0.26, 24), S("pote-plastico", 0x7a8a6a, 0.55), feed, 0, 0.13, 0, {});
  const lidMat = kit.surface("hotel:copa:tampa-racao", { roughness: 0.6 });
  lidMat.map = kit.paint("hotel:copa:tampa-racao", drawFeedLid, 256, "color");
  m.mesh(new T.CylinderGeometry(0.115, 0.115, 0.02, 24), lidMat, feed, 0, 0.27, 0, {});
  feed.position.set(COPA.minX + 0.3, 0, COPA.minZ + 0.3);
  root.add(feed);

  // --- calendário de abril de 2005 na parede norte
  const calMat = kit.surface("hotel:copa:calendario", { roughness: 0.9 });
  calMat.map = kit.paint("hotel:copa:calendario", drawCalendar, 512, "color");
  m.mesh(new T.PlaneGeometry(0.3, 0.42), calMat, root, COPA.minX + 1.0, 1.5, COPA.minZ + 0.012, { cast: false }).rotation.z = 0.02;

  // --- mesinha com o banco (encostada no sul)
  const tx = (COPA_TABLE.x0 + COPA_TABLE.x1) / 2;
  const tz = (COPA_TABLE.z0 + COPA_TABLE.z1) / 2;
  m.box(COPA_TABLE.x1 - COPA_TABLE.x0, 0.03, COPA_TABLE.z1 - COPA_TABLE.z0, wood, root, tx, 0.74, tz, { chamfer: 0.004 });
  for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) m.box(0.04, 0.725, 0.04, wood, root, tx + dx * 0.26, 0.3625, tz + dz * 0.26, {});
  m.box(0.36, 0.03, 0.26, wood, root, tx - 0.05, 0.44, tz - 0.55, { chamfer: 0.004 });
  for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) m.box(0.03, 0.425, 0.03, wood, root, tx - 0.05 + dx * 0.15, 0.2125, tz - 0.55 + dz * 0.1, {});

  return { root, kettle, flame, wetMug, cleanMug, filter, feed, matches, flashlight, coffeeTin };
}
