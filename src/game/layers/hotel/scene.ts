import type * as THREE from "three";
import { createStaticBatch } from "../../render/batch";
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
import { buildPadlock, type PadlockParts } from "../antessala/models/padlock";
import { buildSideTable } from "../antessala/models/sideTable";
import { buildSofa } from "../antessala/models/sofa";
import { buildAntessalaVitrine } from "../antessala/models/vitrine";
import { CORKBOARD_AT } from "../antessala/models/walls";
import { LAMP, ROOM } from "../antessala/places";
import { ANTESSALA_ROOM } from "../antessala/scene";
import { buildCeilingFixtures, buildNorthDoor, buildSouthDoor, buildWindow, shellMaterials, type ShellMaterials } from "../antessala/shell";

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
  mist: THREE.Texture;
  drawer: THREE.Group;
  padlock: PadlockParts;
  guestbook: GuestbookParts;
  mug: MugParts;
  coatRack: CoatRackParts;
  /** O lote da portaria ainda aberto: as peças do T3 entram nele antes do `finish`. */
  addStatic(obj: THREE.Object3D): void;
  finish(): void;
};

export async function buildHotelScene(m: Maker, root: THREE.Group, step: () => Promise<void>): Promise<HotelScene> {
  const lot = (room: string) => createStaticBatch(m.T, m.own, { material: (mat) => m.kit.baked(mat), name: `hotel-${room}`, nameOf: (key) => `hotel:lote:${room}:${key}` });
  const batch = lot("portaria");
  const floor = buildFloor(m, root, ANTESSALA_ROOM);
  batch.add(floor.mesh);
  if (floor.wear) batch.add(floor.wear);
  for (const wall of buildWalls(m, root, ANTESSALA_ROOM)) batch.add(wall);
  batch.add(buildCeiling(m, root, ANTESSALA_ROOM));
  for (const piece of buildSkirting(m, root, ANTESSALA_ROOM)) batch.add(piece);
  await step();
  const mats = shellMaterials(m);
  const north = buildNorthDoor(m, mats);
  root.add(north.root);
  batch.add(north.root);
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
  const pose = (obj: THREE.Object3D, at: { x: number; y: number; z: number; ry: number }) => {
    obj.position.set(at.x, at.y, at.z);
    obj.rotation.y = at.ry;
    root.add(obj);
    return obj;
  };
  const guestbook = buildGuestbook(m);
  pose(guestbook.root, GUESTBOOK_AT);
  const mug = buildMug(m);
  pose(mug.root, MUG_AT);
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
  batch.add(pose(buildAntessalaVitrine(m).root, VITRINE_AT));
  batch.add(pose(buildCorkboard(m).root, CORKBOARD_AT));
  await step();

  return {
    mats,
    lampPivot: pivot,
    northLeaves: north.leaves,
    mist: win.mist,
    drawer,
    padlock,
    guestbook,
    mug,
    coatRack,
    addStatic: (obj) => batch.add(obj),
    finish() {
      batch.build(root);
      copa.build(root);
      varanda.build(root);
    },
  };
}
