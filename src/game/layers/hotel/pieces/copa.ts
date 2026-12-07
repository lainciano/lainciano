import type * as THREE from "three";
import type { HdKit } from "../../../render/hdKit";
import type { Maker } from "../../../render/kit";
import { COPA, COPA_CHAIRS, COPA_COUNTER, COPA_FILTER, COPA_FRIDGE, COPA_GAS, COPA_STOVE, COPA_TABLE, COPA_WALL_CABINET } from "../../antessala/annex";
import { buildChair, buildFridge, buildGasBottle, buildSinkCounter, buildStove, buildTable, buildWallCabinet } from "./copa.furniture";
import { createCopaTools, loose, type CopaTools, type V3 } from "./copa.kit";
import {
  buildBareBulb,
  buildCalendar,
  buildCanister,
  buildClayFilter,
  buildClothFilter,
  buildCoffeePot,
  buildCoffeeTin,
  buildDishRack,
  buildDishTowel,
  buildEnamelMug,
  buildFeedPot,
  buildFlashlight,
  buildGlass,
  buildKettle,
  buildLighter,
  buildNewspaper,
  buildSoap,
  buildSparkLighter,
  buildThermos,
} from "./copa.things";

/**
 * A copa dos funcionários (F3, 06/12; pedido do dono: "como se aquele ambiente fosse de vez em quando frequentado e
 * usado"). Ficha de gesto: o Vigia fez café de madrugada e saiu sem arrumar. A chaleira ficou na boca da frente do
 * fogão, o coador de pano ainda em cima do bule, a lata de pó aberta com a colher enfiada e a tampa encostada, um pouco
 * de pó no tampo; a caneca dele lavada de boca para baixo no escorredor, a outra, limpa, ao lado do bule; o isqueiro
 * largado na beira do balcão; o pano de prato no puxador do forno; a porta debaixo da pia e a do meio do armário aéreo
 * ficaram abertas; uma cadeira puxada, a outra enfiada na mesa com o jornal de ontem e um copo com um resto d'água.
 *
 * Nós para o jogo (F5): o que se mexe é solto (`userData.interactive` ou `dynamic`, fora do lote) e tem nome:
 * - `fogao:botao-1..4` (girar `rotation.z`; 1 = boca da frente-norte, a da chaleira), `fogao:acendedor` (afunda em z),
 *   `fogao:boca-1..4`, `fogao:chama-1..4` (escondidas), `fogao:forno` (girar `rotation.x` positivo abre);
 * - `botijao:registro` (girar `rotation.y`), `acendedor` + `acendedor:gatilho` (a pistola de faísca no prego);
 * - `chaleira` + `chaleira:tampa`, `bule` + `bule:tampa`, `coador`;
 * - `lata-cafe` + `lata-cafe:tampa`, `lata-cafe:colher`, `lata-cafe:po` (o nível do pó);
 * - `caneca` (a limpa), `caneca-lascada` (no escorredor), `isqueiro`, `filtro` + `filtro:torneira-chave`,
 *   `pano-prato` (filho da porta do forno), `pote-racao`, `lanterna`.
 * Coordenadas da portaria (a copa está a leste dela).
 */

const TOP = COPA_COUNTER.top;
const EAST = -Math.PI / 2;

export type CopaParts = {
  root: THREE.Group;
  /** A chaleira de alumínio na boca 1 do fogão. */
  kettle: THREE.Group;
  kettleLid: THREE.Group;
  /** A chama da boca da chaleira (aparece quando acende, T5); as quatro estão em `stove.flames`. */
  flame: THREE.Mesh;
  stove: { root: THREE.Group; knobs: THREE.Group[]; burners: THREE.Group[]; flames: THREE.Mesh[]; igniter: THREE.Group; ovenDoor: THREE.Group };
  gasValve: THREE.Group;
  sparkLighter: THREE.Group;
  sparkTrigger: THREE.Group;
  /** O bule de esmalte com o coador de pano em cima. */
  coffeePot: THREE.Group;
  coffeePotLid: THREE.Group;
  clothFilter: THREE.Group;
  /** A caneca lavada, de boca para baixo no escorredor. */
  wetMug: THREE.Group;
  /** A caneca limpa ao lado do bule (a do café e da água do cachorro, T5). */
  cleanMug: THREE.Group;
  filter: THREE.Group;
  filterTap: THREE.Group;
  feed: THREE.Group;
  /** O isqueiro (no lugar dos fósforos, 06/12). */
  lighter: THREE.Group;
  /** Nome antigo do isqueiro (o jogo o usa como `matches`). */
  matches: THREE.Group;
  flashlight: THREE.Group;
  coffeeTin: THREE.Group;
  coffeeTinLid: THREE.Group;
  coffeeSpoon: THREE.Group;
  coffeePowder: THREE.Mesh;
  dishTowel: THREE.Mesh;
  cabinetDoors: THREE.Group[];
  fridgeDoor: THREE.Group;
};

/** Põe a peça no lugar (base no chão ou no tampo), girada. */
function place<O extends THREE.Object3D>(root: THREE.Object3D, o: O, x: number, y: number, z: number, ry = 0): O {
  o.position.set(x, y, z);
  o.rotation.y = ry;
  root.add(o);
  return o;
}

const mid = (a: number, b: number) => (a + b) / 2;

/**
 * Sombra de contato macia sob um objeto solto no tampo: os soltos ficam fora do lote e o assado não escurece o tampo
 * debaixo deles, então um decalque de gradiente (sem luz, transparente) assenta o objeto. Raios em metros.
 */
function contactShadow(t: CopaTools, parent: THREE.Object3D, x: number, y: number, z: number, rx: number, rz: number, ry = 0): void {
  const mat = t.kit.surface("hotel:copa:sombra-contato", { color: 0x000000, roughness: 1, transparent: true, opacity: 0.85, lit: false });
  if (!mat.map) {
    mat.map = t.kit.paint(
      "hotel:copa:sombra-contato",
      (g, w, h) => {
        const grd = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
        grd.addColorStop(0, "rgba(0,0,0,.7)");
        grd.addColorStop(0.55, "rgba(0,0,0,.35)");
        grd.addColorStop(1, "rgba(0,0,0,0)");
        g.clearRect(0, 0, w, h);
        g.fillStyle = grd;
        g.fillRect(0, 0, w, h);
      },
      256,
      "color",
    );
    mat.depthWrite = false;
  }
  const decal = t.m.mesh(new t.T.PlaneGeometry(2 * rx, 2 * rz).rotateX(-Math.PI / 2), mat, parent, x, y + 0.0008, z, { cast: false, recv: false, ry });
  decal.name = "sombra-contato";
  decal.renderOrder = 1;
}

export function buildCopa(m: Maker, kit: HdKit): CopaParts {
  const t: CopaTools = createCopaTools(m, kit);
  const { T } = m;
  const root = new T.Group();
  root.name = "copa-pecas";

  // --- balcão de pia na parede leste (frente para oeste); a cuba sob a janela
  const counterLen = COPA_COUNTER.z1 - COPA_COUNTER.z0;
  const counterD = COPA_COUNTER.x1 - COPA_COUNTER.x0;
  const counterZ = mid(COPA_COUNTER.z0, COPA_COUNTER.z1);
  const sinkZ = 1.0;
  const counter = buildSinkCounter(t, counterLen, counterD, TOP, sinkZ - counterZ);
  place(root, counter.root, mid(COPA_COUNTER.x0, COPA_COUNTER.x1), 0, counterZ, EAST);

  // azulejo branco atrás da pia e do fogão, do tampo até a altura do peitoril
  const tileH = 1.5 - TOP;
  const tileZ0 = COPA_COUNTER.z0;
  const tileZ1 = COPA_STOVE.z1;
  t.rbox(0.008, tileH, tileZ1 - tileZ0, 0.002, t.mats.tiles, root, COPA.maxX - 0.004, TOP + tileH / 2, mid(tileZ0, tileZ1), { maxCell: 0.15 });

  // --- armário aéreo por cima do filtro e do começo do balcão
  const W = COPA_WALL_CABINET;
  const cab = buildWallCabinet(t, W.z1 - W.z0, W.y1 - W.y0, W.x1 - W.x0);
  place(root, cab.root, mid(W.x0, W.x1), W.y0, mid(W.z0, W.z1), EAST);

  // --- fogão no canto sudeste, botijão ao lado, a mangueira por trás
  const stove = buildStove(t, COPA_STOVE.top);
  const stoveX = mid(COPA_STOVE.x0, COPA_STOVE.x1);
  const stoveZ = mid(COPA_STOVE.z0, COPA_STOVE.z1);
  place(root, stove.root, stoveX, 0, stoveZ, EAST);
  const hoseWorld: V3[] = [
    [COPA_GAS.x + 0.065 * Math.cos(0.6), 0.505, COPA_GAS.z - 0.065 * Math.sin(0.6)],
    [COPA_GAS.x + 0.12, 0.47, COPA_GAS.z + 0.02],
    [COPA_GAS.x + 0.12, 0.36, COPA_GAS.z + 0.1],
    [COPA_GAS.x + 0.2, 0.1, 2.345],
    [COPA_GAS.x + 0.5, 0.07, 2.35],
    [COPA.maxX - 0.08, 0.3, 2.345],
    [COPA.maxX - 0.1, 0.5, 2.335],
  ];
  const gas = buildGasBottle(
    t,
    hoseWorld.map(([x, y, z]) => [x - COPA_GAS.x, y, z - COPA_GAS.z] as V3),
  );
  place(root, gas.root, COPA_GAS.x, 0, COPA_GAS.z, 0.6);
  gas.root.children.at(-1)!.rotation.y = -0.6; // a mangueira está no referencial do mundo, sem o giro do casco
  // o pano de prato no puxador do forno (vai junto com a porta)
  const towel = buildDishTowel(t, 0.18, 0.007);
  towel.position.set(0.04, stove.ovenHandle.y, stove.ovenHandle.z);
  towel.rotation.y = 0.04;
  stove.ovenDoor.add(towel);
  // a pistola de faísca num prego no azulejo, entre o balcão e o fogão
  const spark = buildSparkLighter(t);
  t.cyl(0.0025, 0.0025, 0.03, 8, t.mats.iron, root, COPA.maxX - 0.015, 1.47, 1.76, { rz: Math.PI / 2 });
  place(root, spark.root, COPA.maxX - 0.022, 1.47, 1.76, EAST + 0.15);
  loose(spark.root, "acendedor");

  // --- a chaleira na boca 1 (apagada; a água de ontem ainda morna)
  const kettle = buildKettle(t);
  place(root, kettle.root, COPA_STOVE.burner.x, COPA_STOVE.top + 0.04, COPA_STOVE.burner.z, 2.2);
  loose(kettle.root, "chaleira");

  // --- em cima do balcão, de sul para norte
  const front = COPA_COUNTER.x0;
  const lighter = place(root, buildLighter(t), front + 0.07, TOP, 1.69, 0.5);
  loose(lighter, "isqueiro");
  const tin = buildCoffeeTin(t);
  place(root, tin.root, front + 0.22, TOP, 1.63, -2.1);
  loose(tin.root, "lata-cafe");
  const pot = buildCoffeePot(t);
  place(root, pot.root, front + 0.39, TOP, 1.5, Math.PI - 0.3);
  loose(pot.root, "bule");
  const clothFilter = buildClothFilter(t);
  place(root, clothFilter, front + 0.39, TOP + 0.168, 1.5, Math.PI + 0.35);
  loose(clothFilter, "coador");
  const cleanMug = place(root, buildEnamelMug(t, "caneca"), front + 0.17, TOP, 1.42, 2.4);
  loose(cleanMug, "caneca");
  place(root, buildSoap(t), front + 0.08, TOP, 1.3, 0.3);
  // as sombras de contato dos soltos no tampo
  contactShadow(t, root, front + 0.07, TOP, 1.69, 0.055, 0.03, 0.5);
  contactShadow(t, root, front + 0.22, TOP, 1.63, 0.085, 0.085);
  contactShadow(t, root, front + 0.39, TOP, 1.5, 0.1, 0.1);
  contactShadow(t, root, front + 0.17, TOP, 1.42, 0.065, 0.065);
  contactShadow(t, root, front + 0.42, TOP, 0.06, 0.08, 0.08);
  contactShadow(t, root, front + 0.46, TOP, 0.2, 0.09, 0.09);
  // escorredor ao norte da cuba, com a caneca lascada emborcada
  const rack = place(root, buildDishRack(t), front + 0.29, TOP, 0.5, EAST);
  const wetMug = buildEnamelMug(t, "caneca-lascada");
  wetMug.position.set(front + 0.2, TOP + 0.032 + 0.0988, 0.42);
  wetMug.rotation.set(Math.PI, 0.7, 0);
  root.add(wetMug);
  loose(wetMug, "caneca-lascada");
  void rack;
  // a garrafa térmica e a lata de açúcar no fundo, embaixo do aéreo
  place(root, buildThermos(t), front + 0.42, TOP, 0.06, -1.9);
  place(root, buildCanister(t, "AÇÚCAR", 0.065, 0.16, "#2d5a8a"), front + 0.46, TOP, 0.2, -1.4);

  // --- filtro de barro no canto nordeste, a torneira para a copa
  const filter = buildClayFilter(t, 0.45);
  place(root, filter.root, mid(COPA_FILTER.x0, COPA_FILTER.x1), 0, mid(COPA_FILTER.z0, COPA_FILTER.z1), EAST);
  filter.root.name = "filtro";
  filter.root.userData.interactive = true;

  // --- geladeira no canto noroeste
  const fridge = buildFridge(t, COPA_FRIDGE.x1 - COPA_FRIDGE.x0, 1.5, COPA_FRIDGE.z1 - COPA_FRIDGE.z0);
  place(root, fridge.root, mid(COPA_FRIDGE.x0, COPA_FRIDGE.x1), 0, mid(COPA_FRIDGE.z0, COPA_FRIDGE.z1), 0);

  // --- mesa encostada no sul, as duas cadeiras; o jornal e o copo
  const tableH = 0.76;
  place(root, buildTable(t, COPA_TABLE.x1 - COPA_TABLE.x0, COPA_TABLE.z1 - COPA_TABLE.z0, tableH), mid(COPA_TABLE.x0, COPA_TABLE.x1), 0, mid(COPA_TABLE.z0, COPA_TABLE.z1), 0);
  const [ca, cb] = COPA_CHAIRS;
  place(root, buildChair(t, true), mid(ca.x0, ca.x1), 0, mid(ca.z0, ca.z1), 0.55);
  place(root, buildChair(t, false), mid(cb.x0, cb.x1), 0, mid(cb.z0, cb.z1), 0.06);
  place(root, buildNewspaper(t), COPA_TABLE.x0 + 0.24, tableH, COPA_TABLE.z0 + 0.3, 0.35);
  place(root, buildGlass(t), COPA_TABLE.x1 - 0.18, tableH, COPA_TABLE.z0 + 0.16, 0);

  // --- o resto: pano de chão na frente da pia, pote de ração, lanterna no prego, calendário, lâmpada nua
  t.rbox(0.42, 0.008, 0.3, 0.003, t.mats.rag, root, front - 0.22, 0.004, sinkZ + 0.04, { ry: 0.12, cast: false, maxCell: 0.1 });
  const feed = place(root, buildFeedPot(t), COPA_FRIDGE.x1 + 0.2, 0, COPA.minZ + 0.2, 0.4);
  loose(feed, "pote-racao");
  t.cyl(0.0025, 0.0025, 0.04, 8, t.mats.iron, root, COPA.minX + 0.6, 1.47, COPA.maxZ - 0.02, { rx: Math.PI / 2 });
  const flashlight = place(root, buildFlashlight(t), COPA.minX + 0.6, 1.39, COPA.maxZ - 0.045, Math.PI);
  loose(flashlight, "lanterna");
  place(root, buildCalendar(t), COPA.minX + 1.0, 1.5, COPA.minZ + 0.008, 0).rotation.z = 0.02;
  const bulbDrop = 0.19;
  place(root, buildBareBulb(t, bulbDrop), mid(COPA.minX, COPA.maxX), COPA.h, mid(COPA.minZ, COPA.maxZ), 0);

  // a chama da boca 1 é a que o café acende
  const flame = stove.flames[0];
  loose(flame, "fogao:chama-1");
  // as portas dos armários e da geladeira ficam no lote (ninguém as abre no jogo, por ora)
  for (const o of [...stove.knobs, stove.igniter, stove.ovenDoor, gas.valve, spark.trigger, kettle.lid, pot.lid, tin.lid, tin.spoon]) o.userData.dynamic = true;

  return {
    root,
    kettle: kettle.root,
    kettleLid: kettle.lid,
    flame,
    stove: { root: stove.root, knobs: stove.knobs, burners: stove.burners, flames: stove.flames, igniter: stove.igniter, ovenDoor: stove.ovenDoor },
    gasValve: gas.valve,
    sparkLighter: spark.root,
    sparkTrigger: spark.trigger,
    coffeePot: pot.root,
    coffeePotLid: pot.lid,
    clothFilter,
    wetMug,
    cleanMug,
    filter: filter.root,
    filterTap: filter.tap,
    feed,
    lighter,
    matches: lighter,
    flashlight,
    coffeeTin: tin.root,
    coffeeTinLid: tin.lid,
    coffeeSpoon: tin.spoon,
    coffeePowder: tin.powder,
    dishTowel: towel,
    cabinetDoors: [...cab.doors, ...counter.doors],
    fridgeDoor: fridge.door,
  };
}
