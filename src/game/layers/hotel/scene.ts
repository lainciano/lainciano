import type * as THREE from "three";
import { createStaticBatch, fuseLoose } from "../../render/batch";
import type { HdKit } from "../../render/hdKit";
import { ceiling as pbrCeiling, granilite, wall as pbrWall } from "../../render/pbr/library";
import { buildCopa, type CopaParts } from "./pieces/copa";
import { buildDesk, type DeskParts } from "./pieces/desk";
import { buildPack, type PackParts } from "./pieces/pack";
import { buildPorch, type PorchParts } from "./pieces/porch";
import { buildKeyBoard, buildTallClock, type KeyBoardParts, type TallClockParts } from "./pieces/walls";
import { buildCeiling, buildFloor, buildLamp, buildSkirting, buildWalls, type Maker } from "../../render/kit";
import { buildAnnex } from "../antessala/annex.scene";
import { buildCoatRack, type CoatRackParts } from "../antessala/models/coatRack";
import { buildCorkboard } from "../antessala/models/corkboard";
import { buildCounter, buildCounterDrawer, PADLOCK_AT } from "../antessala/models/counter";
import { COAT_AT, VITRINE_AT } from "../antessala/models/fixtures";
import { buildGuestbook, type GuestbookParts } from "../antessala/models/guestbook";
import { buildHeater } from "../antessala/models/heater";
import { buildLivingRug, HEATER_AT, SIDE_TABLE_AT, SOFA_AT } from "../antessala/models/living";
import { buildMug, type MugParts } from "../antessala/models/mug";
import { GUESTBOOK_AT, MUG_AT } from "../antessala/models/onCounter";
import { buildPadlock, PADLOCK, WHEELS, wheelCenter, type PadlockParts } from "../antessala/models/padlock";
import { buildDrawerContents, type WindingParts } from "../antessala/models/winding";
import { buildSideTable } from "../antessala/models/sideTable";
import { buildSofa } from "../antessala/models/sofa";
import { buildAntessalaVitrine } from "../antessala/models/vitrine";
import { CORKBOARD_AT } from "../antessala/models/walls";
import { LAMP, NORTH_DOOR, ROOM } from "../antessala/places";
import { ANTESSALA_ROOM } from "../antessala/scene";
import { buildBasementOpening, buildCeilingFixtures, buildNorthDoor, buildSouthDoor, buildWindow, shellMaterials, type ShellMaterials } from "../antessala/shell";

/**
 * O térreo do Episódio 1 (camada `hotel`, só na alta fidelidade): a casca da portaria (piso, paredes, forro, as portas,
 * a janela, as fluorescentes apagadas, a lâmpada âmbar), a copa e a varanda em volta, e o que fica da portaria antiga
 * (balcão em L com a gaveta e o cadeado, sofá, mesinha, tapete, aquecedor, cabideiro, vitrine, quadro de avisos, livro
 * de hóspedes, caneca). As peças novas do episódio (T3) entram por `pieces/`. Estático em um lote por sala.
 */

export type HotelScene = {
  mats: ShellMaterials;
  lampPivot: THREE.Group;
  northLeaves: THREE.Group[];
  /** Caixa de acerto invisível da porta norte: a mira no meio da porta dupla passava pela fresta entre as folhas. */
  northHit: THREE.Mesh;
  mist: THREE.Texture;
  drawer: THREE.Group;
  padlock: PadlockParts;
  /** Dentro da gaveta: a chave do relógio e o bilhete (T5). */
  drawerContents: WindingParts;
  /** Alvos invisíveis do painel de foco do cadeado: um por roda e a argola. */
  lockPieces: THREE.Object3D[];
  lockShackle: THREE.Object3D;
  guestbook: GuestbookParts;
  mug: MugParts;
  desk: DeskParts;
  keyBoard: KeyBoardParts;
  copa: CopaParts;
  porch: PorchParts;
  pack: PackParts;
  clock: TallClockParts;
  coatRack: CoatRackParts;
  /**
   * Caixas de acerto invisíveis das peças que foram para o lote estático (a malha delas some no `finish`): o filtro, o
   * casaco do cabideiro, o tronco do relógio (o pêndulo e a chave 12), o quadro de chaves e o corpo da secretária.
   */
  hits: { filter: THREE.Mesh; coat: THREE.Mesh; clock: THREE.Mesh; keyBoard: THREE.Mesh; machine: THREE.Mesh };
  /** O lote da portaria ainda aberto: as peças do T3 entram nele antes do `finish`. */
  addStatic(obj: THREE.Object3D): void;
  finish(): void;
};

export async function buildHotelScene(m: Maker, root: THREE.Group, step: () => Promise<void>): Promise<HotelScene> {
  const lot = (room: string) => createStaticBatch(m.T, m.own, { material: (mat) => m.kit.baked(mat), name: `hotel-${room}`, nameOf: (key) => `hotel:lote:${room}:${key}` });
  const batch = lot("portaria");
  const floor = buildFloor(m, root, ANTESSALA_ROOM);
  // M2: os materiais da prova B (cor, normal e aspereza do mesmo desenho), no lugar dos desenhos da era PSX
  const hd = m.kit as HdKit;
  if (typeof hd.pbr === "function") {
    // quatro placas com tom um pouco diferente (como placas reais); manter quatro materiais mantém o lote e o assado
    const tones = [0xffffff, 0xf3efe6, 0xfaf6ee, 0xece8df];
    const tiles = tones.map((color) => hd.pbr("granilite", granilite, { normalScale: 0.6, color }));
    // a casca da portaria recebe o lightmap por texel (A2): a marca diz a ilha do atlas
    for (const t of tiles) t.userData.lightmap = "piso";
    floor.mesh.material = Array.isArray(floor.mesh.material) ? floor.mesh.material.map((_, i) => tiles[i % tiles.length]) : tiles[0];
  }
  batch.add(floor.mesh);
  for (const wall of buildWalls(m, root, ANTESSALA_ROOM)) {
    if (typeof hd.pbr === "function") {
      const id = wall.name.replace("parede-", "");
      const width = id === "norte" || id === "sul" ? ANTESSALA_ROOM.width : ANTESSALA_ROOM.depth;
      const seed = { norte: 11, sul: 12, oeste: 13, leste: 14 }[id] ?? 15;
      wall.material = hd.pbr(`parede-${id}`, () => pbrWall(seed, width), { normalScale: 0.5 });
      (wall.material as THREE.Material).userData.lightmap = `parede-${id}`;
    }
    batch.add(wall);
  }
  const ceil = buildCeiling(m, root, ANTESSALA_ROOM);
  if (typeof hd.pbr === "function") {
    ceil.material = hd.pbr("teto-hotel", pbrCeiling, { normalScale: 0.5 });
    (ceil.material as THREE.Material).userData.lightmap = "teto";
  }
  batch.add(ceil);
  for (const piece of buildSkirting(m, root, ANTESSALA_ROOM)) batch.add(piece);
  await step();
  const mats = shellMaterials(m);
  const north = buildNorthDoor(m, mats);
  root.add(north.root);
  batch.add(north.root);
  // o vão da copa: batente com a espessura da parede, alisares e soleira (sem ele a borda da parede era uma folha)
  const copaDoorway = buildBasementOpening(m, mats);
  root.add(copaDoorway);
  batch.add(copaDoorway);
  const south = buildSouthDoor(m, mats, "noite", true);
  root.add(south);
  batch.add(south);
  const win = buildWindow(m, mats, "noite");
  root.add(win.root);
  batch.add(win.root);
  const ceiling = buildCeilingFixtures(m, mats);
  root.add(ceiling.root);
  batch.add(ceiling.root);
  // a lâmpada âmbar pendente sobre o balcão (a luz dela é assada; não balança)
  const { pivot } = buildLamp(m, LAMP.x, ROOM.h, LAMP.z, LAMP.bulbY, { cord: 0.006 });
  root.add(pivot);
  batch.add(pivot);
  // a copa e a varanda
  const annex = buildAnnex(m, root, mats);
  const copa = lot("copa");
  const varanda = lot("varanda");
  for (const p of annex.copaStatics) copa.add(p);
  for (const p of annex.varandaStatics) varanda.add(p);
  // as peças da copa (T3): o que o café e o cachorro usam fica solto
  const copaParts = buildCopa(m, m.kit as HdKit);
  root.add(copaParts.root);
  for (const o of [copaParts.kettle, copaParts.flame, copaParts.wetMug, copaParts.cleanMug, copaParts.feed, copaParts.matches, copaParts.flashlight, copaParts.coffeeTin]) o.userData.interactive = true;
  copa.add(copaParts.root);
  // as peças da varanda (T3)
  const porch = buildPorch(m, m.kit as HdKit);
  root.add(porch.root);
  for (const o of [porch.chair, porch.ashtray, porch.bowl, porch.butt]) o.userData.interactive = true;
  varanda.add(porch.root);
  await step();

  // balcão em L: o corpo vai para o lote; a gaveta e o cadeado ficam soltos (abrem)
  const counter = buildCounter(m);
  root.add(counter.root);
  batch.add(counter.root);
  const drawer = buildCounterDrawer(m);
  root.add(drawer);
  const padlock = buildPadlock(m);
  padlock.root.position.set(PADLOCK_AT.x, PADLOCK_AT.y, PADLOCK_AT.z);
  padlock.root.rotation.y = PADLOCK_AT.ry;
  root.add(padlock.root);
  const drawerContents = buildDrawerContents(m, drawer);
  // alvos do painel de foco do cadeado: uma caixa invisível por roda (um pouco à frente, para o raio pegar) e uma na argola
  const lockMat = m.own(new m.T.MeshBasicMaterial({ visible: false }));
  const lockPieces: THREE.Object3D[] = [];
  for (let i = 0; i < WHEELS; i++) {
    const [wx, wy, wz] = wheelCenter(i);
    const box = new m.T.Mesh(m.own(new m.T.BoxGeometry(PADLOCK.wheel.pitch * 0.94, PADLOCK.wheel.r * 2.2, PADLOCK.wheel.r * 2.2)), lockMat);
    box.position.set(wx, wy, wz + 0.006);
    box.name = `alvo:roda-${i}`;
    box.userData.lit = false;
    padlock.root.add(box);
    lockPieces.push(box);
  }
  const lockShackle = new m.T.Mesh(m.own(new m.T.BoxGeometry(PADLOCK.shackle.legX * 2.3, 0.024, 0.016)), lockMat);
  lockShackle.position.set(0, PADLOCK.shackle.topY - 0.004, 0);
  lockShackle.name = "alvo:argola";
  lockShackle.userData.lit = false;
  padlock.root.add(lockShackle);
  const northHit = new m.T.Mesh(m.own(new m.T.BoxGeometry(NORTH_DOOR.x1 - NORTH_DOOR.x0 - 0.12, NORTH_DOOR.top - 0.1, 0.04)), lockMat);
  northHit.position.set((NORTH_DOOR.x0 + NORTH_DOOR.x1) / 2, (NORTH_DOOR.top - 0.1) / 2 + 0.02, NORTH_DOOR.wallZ - 0.08);
  northHit.name = "alvo:porta-norte";
  northHit.userData.lit = false;
  northHit.userData.dynamic = true;
  root.add(northHit);
  const pose = (obj: THREE.Object3D, at: { x: number; y: number; z: number; ry: number }) => {
    obj.position.set(at.x, at.y, at.z);
    obj.rotation.y = at.ry;
    root.add(obj);
    return obj;
  };
  // o livro de hóspedes aberto na linha em branco, de frente para quem chega; a caneca de horas ao lado do monitor
  const guestbook = buildGuestbook(m);
  pose(guestbook.root, { ...GUESTBOOK_AT, x: 0.9, z: -0.2 });
  const mug = buildMug(m);
  pose(mug.root, { ...MUG_AT, x: 1.27, z: -0.72 });
  // o canto do balcão (T3): o que o jogo mexe fica solto; o resto vai para o lote
  const desk = buildDesk(m, m.kit as HdKit);
  root.add(desk.root);
  for (const o of [desk.screen, desk.keyboard, desk.machineLed, ...desk.machineReels, desk.printerCard, desk.bell, desk.logbook]) o.userData.interactive = true;
  batch.add(desk.root);
  // peças de parede (T3): o quadro de chaves atrás do balcão e o relógio alto na parede norte
  const keyBoard = buildKeyBoard(m, m.kit as HdKit);
  root.add(keyBoard.root);
  keyBoard.masterCard.userData.interactive = true;
  batch.add(keyBoard.root);
  const clock = buildTallClock(m, m.kit as HdKit);
  root.add(clock.root);
  for (const o of [clock.pendulum, clock.door, clock.hourHand, clock.minuteHand, ...clock.weights]) o.userData.dynamic = true;
  batch.add(clock.root);
  await step();
  // o estar e o lado sul/leste
  const rug = buildLivingRug(m);
  root.add(rug.root);
  batch.add(rug.root);
  batch.add(pose(buildSofa(m).root, SOFA_AT));
  batch.add(pose(buildSideTable(m).root, SIDE_TABLE_AT));
  batch.add(pose(buildHeater(m).root, HEATER_AT));
  const coatRack = buildCoatRack(m);
  batch.add(pose(coatRack.root, COAT_AT));
  // o maço com o último cigarro, escondido no bolso do casaco (aparece na mão quando se tira, T5)
  const pack = buildPack(m, m.kit as HdKit);
  pack.root.userData.interactive = true;
  root.add(pack.root);
  batch.add(pose(buildAntessalaVitrine(m).root, VITRINE_AT));
  batch.add(pose(buildCorkboard(m).root, CORKBOARD_AT));
  await step();

  // caixas de acerto: medidas na pose final, antes de o lote levar as malhas
  const hitMat = m.own(new m.T.MeshBasicMaterial({ visible: false }));
  const hitFor = (name: string, obj: THREE.Object3D | null | undefined, pad = 0.02, shrink?: { y0?: number; y1?: number }) => {
    const box = new m.T.Box3();
    if (obj) {
      obj.updateWorldMatrix(true, true);
      box.setFromObject(obj);
    }
    if (shrink?.y0 !== undefined) box.min.y = Math.max(box.min.y, shrink.y0);
    if (shrink?.y1 !== undefined) box.max.y = Math.min(box.max.y, shrink.y1);
    const size = box.getSize(new m.T.Vector3()).addScalar(pad * 2);
    const hit = new m.T.Mesh(m.own(new m.T.BoxGeometry(Math.max(size.x, 0.05), Math.max(size.y, 0.05), Math.max(size.z, 0.05))), hitMat);
    box.getCenter(hit.position);
    hit.name = `alvo:${name}`;
    hit.userData.lit = false;
    hit.userData.dynamic = true;
    root.add(hit);
    return hit;
  };
  const hits = {
    filter: hitFor("filtro", copaParts.filter),
    // o casaco: a metade de cima do cabideiro (o pé fica de fora)
    coat: hitFor("casaco", coatRack.root, 0.02, { y0: 0.9 }),
    // o tronco do relógio, onde ficam o pêndulo e a chave
    clock: hitFor("relogio", clock.root, 0.02, { y0: 0.35, y1: 1.55 }),
    keyBoard: hitFor("quadro-chaves", keyBoard.root, 0.01),
    machine: hitFor("secretaria", desk.root.getObjectByName("secretaria")),
  };

  return {
    hits,
    mats,
    lampPivot: pivot,
    northLeaves: north.leaves,
    northHit,
    mist: win.mist,
    drawer,
    padlock,
    drawerContents,
    lockPieces,
    lockShackle,
    guestbook,
    mug,
    desk,
    keyBoard,
    copa: copaParts,
    porch,
    pack,
    clock,
    coatRack,
    addStatic: (obj) => batch.add(obj),
    finish() {
      batch.build(root);
      copa.build(root);
      varanda.build(root);
      // as peças soltas (teclado, filtro, chaleira, botões do fogão…) viram uma malha por material
      fuseLoose(m.T, m.own, root);
    },
  };
}
