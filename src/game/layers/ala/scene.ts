import type * as THREE from "three";
import { createStaticBatch } from "../../render/batch";
import { buildCeiling, buildFloor, buildSkirting, buildWalls, createMaker, kitGlass, type Maker, type Opening, type RoomSpec, type WallId } from "../../render/kit";
import type { Own } from "../types";
import { BEDSIDE, LAMP_12, NORTH_WINDOW, POOL_GLASS, READING_LAMP, SCONCE_LIT } from "./light";
import { ALA_ROOMS, CORREDOR, FURNITURE, LEITURA, QUARTOS, SACADA, SAGUAO, WALL, type AlaRoom, type AlaRoomId, type Gap } from "./plan";
import { buildAlaPieces } from "./pieces";
import { drawBoards, drawCarpet, drawCarpetPath, drawCeilingOld, drawDoorWood, drawPlaster, drawWallpaper } from "./textures";

/**
 * A casca da ala dos quartos (Episódio 2, E1): piso, paredes, forro e rodapé de cada cômodo pelo kit de sala (cada um
 * com o próprio prefixo de textura), os batentes e as folhas das portas com a bandeira de vidro, as janelas, a grade
 * da sacada, as arandelas e os volumes dos móveis que a planta já colide (camas, estantes, piano, sofás). O que é
 * estático entra em um lote por cômodo; o que muda com o estado (a janela do 12) fica solto. As peças em detalhe são
 * do E2 (laboratório com orçamento).
 */

export type AlaScene = {
  /** Caixas de acerto invisíveis dos objetos (as folhas foram para o lote). */
  hits: { portaria: THREE.Mesh; door7: THREE.Mesh; door8: THREE.Mesh; door12: THREE.Mesh; window12: THREE.Mesh };
  /** Os fatos dos quartos (E4): o mesmo maço no 9, no 10 e no 11; a foto 3×4 no 10; a máquina de escrever. */
  facts: { maco9: THREE.Mesh; maco10: THREE.Mesh; maco11: THREE.Mesh; foto: THREE.Mesh; typewriter: THREE.Mesh; bilhete: THREE.Mesh; clock12: THREE.Mesh };
  /** O casaco dela na cadeira do 12 (só na noite 3). */
  coat12: THREE.Group;
  /** A dobradiça da porta do 12 (gira: 8 cm na corrente; aberta na noite 3). */
  door12: THREE.Object3D;
  /** As folhas da janela do 12 (fechada até a viagem; E5/E6). */
  window12: THREE.Group;
  finish(): void;
};

/** Barra do lambri (a linha da grade das paredes com papel). */
const BAND = 0.9;
const DOOR_H = 2.08;
const WINDOW_H = 2.1;
const SIDE: Record<Gap["side"], WallId> = { n: "n", s: "s", w: "o", e: "l" };
const center = (r: AlaRoom["rect"]) => ({ x: (r.minX + r.maxX) / 2, z: (r.minZ + r.maxZ) / 2 });

/** Altura do vão: portas dos quartos com bandeira até 2,4 m; janelas-porta da sacada 2,1 m; passagens largas 2,4 m. */
function gapHeight(room: AlaRoom, g: Gap): number {
  if (room.id === "sacada" || (room.id === "q11" && g.side === "e") || (room.id === "q12" && g.side === "s")) return WINDOW_H;
  return Math.min(2.4, room.h - 0.05);
}

/** As janelas que não são passagem (o 9 e o 10 para o vale; o vidro da piscina no saguão). */
function windowsOf(id: AlaRoomId): Opening[] {
  const c = (n: "9" | "10") => (QUARTOS[n].minX + QUARTOS[n].maxX) / 2 - center(QUARTOS[n]).x;
  if (id === "q9") return [{ wall: "n", center: c("9"), width: NORTH_WINDOW.w, height: NORTH_WINDOW.h, sill: NORTH_WINDOW.sill }];
  if (id === "q10") return [{ wall: "n", center: c("10"), width: NORTH_WINDOW.w, height: NORTH_WINDOW.h, sill: NORTH_WINDOW.sill }];
  if (id === "saguao") {
    const cz = center(SAGUAO).z;
    return [{ wall: "o", center: (POOL_GLASS.z0 + POOL_GLASS.z1) / 2 - cz, width: POOL_GLASS.z1 - POOL_GLASS.z0, height: POOL_GLASS.top - POOL_GLASS.sill, sill: POOL_GLASS.sill }];
  }
  return [];
}

function roomSpec(room: AlaRoom, seed: number): RoomSpec {
  const c = center(room.rect);
  const W = room.rect.maxX - room.rect.minX;
  const D = room.rect.maxZ - room.rect.minZ;
  const openings: Opening[] = [
    ...room.gaps.map((g) => ({ wall: SIDE[g.side], center: g.at - (g.side === "n" || g.side === "s" ? c.x : c.z), width: g.w, height: gapHeight(room, g) })),
    ...windowsOf(room.id),
  ];
  const saguao = room.id === "saguao" || room.id === "sacada";
  const paper = (k: number, len: number) => (saguao ? drawPlaster(seed + k) : drawWallpaper(seed + k, len, room.h, BAND));
  const floor = room.id === "corredor" ? drawCarpet : room.id === "saguao" || room.id === "sacada" ? undefined : drawBoards;
  return {
    width: W,
    depth: D,
    height: room.h,
    step: 0.2,
    band: BAND,
    seed,
    openings,
    skin: {
      walls: {
        n: { key: "parede-n", draw: paper(1, W) },
        s: { key: "parede-s", draw: paper(2, W) },
        o: { key: "parede-o", draw: paper(3, D) },
        l: { key: "parede-l", draw: paper(4, D) },
      },
      ...(floor ? { floor } : {}),
      ...(room.id === "corredor" ? { wear: drawCarpetPath } : {}),
      ceiling: drawCeilingOld,
    },
  };
}

export async function buildAlaScene(T: typeof THREE, kit: Maker["kit"], own: Own, root: THREE.Group, step: () => Promise<void>): Promise<AlaScene> {
  const base = createMaker(T, kit, own, "ala");
  const lots: { id: string; batch: ReturnType<typeof createStaticBatch> }[] = [];
  const lot = (id: string) => {
    const batch = createStaticBatch(T, own, { material: (mat) => kit.baked(mat), name: `ala-${id}`, nameOf: (key) => `ala:lote:${id}:${key}` });
    lots.push({ id, batch });
    return batch;
  };

  // materiais compartilhados das peças
  const wood = kit.phong({ map: base.tex("porta", drawDoorWood, 256), shininess: 14, specular: 0x1a1208 });
  const frame = kit.phong({ color: 0x2e1c12, shininess: 10 });
  const brass = kit.phong({ color: 0x9a7a3c, shininess: 60, specular: 0x4a3a20 });
  const cloth = kit.phong({ color: 0x6d6658, shininess: 2, specular: 0x000000 });
  const sheet = kit.phong({ color: 0xb9b1a0, shininess: 2, specular: 0x000000 });
  const darkWood = kit.phong({ color: 0x2a1a10, shininess: 8 });
  const ironRail = kit.phong({ color: 0x1c1e1f, shininess: 30, specular: 0x202020 });
  const glass = kitGlass(kit, { tint: 0x8a9a9e, opacity: 0.32, dirt: 0.9 });
  const bulbOn = kit.basic({ color: 0xffd9a0 });
  const shade = kit.phong({ color: 0xc9b48a, shininess: 2, specular: 0x000000 });

  // 1. as cascas (um lote por cômodo; a sacada é só piso e grade: céu aberto)
  for (const [i, room] of ALA_ROOMS.entries()) {
    if (room.id === "q7" || room.id === "q8") continue; // sem quarto atrás: as portas ficam fechadas
    const m = createMaker(T, kit, own, `ala-${room.id}`);
    const c = center(room.rect);
    const group = new T.Group();
    group.name = `ala-${room.id}`;
    group.position.set(c.x, 0, c.z);
    root.add(group);
    const spec = roomSpec(room, 8100 + i * 10);
    const batch = lot(room.id);
    const floor = buildFloor(m, group, spec);
    batch.add(floor.mesh);
    if (floor.wear) batch.add(floor.wear);
    if (room.id === "sacada") {
      // céu aberto: só as fachadas do 11 (oeste) e do 12 (norte), vistas de fora; sul e leste são a grade
      for (const wall of buildWalls(m, group, spec)) {
        if (wall.name === "parede-sul" || wall.name === "parede-leste") wall.removeFromParent();
        else batch.add(wall);
      }
    } else {
      for (const wall of buildWalls(m, group, spec)) batch.add(wall);
      batch.add(buildCeiling(m, group, spec));
      for (const piece of buildSkirting(m, group, spec)) batch.add(piece);
    }
    await step();
  }

  const pieces = new T.Group();
  pieces.name = "ala-pecas";
  root.add(pieces);
  const fixtures = lot("pecas");

  // 2. batentes (centrados na linha da parede, cobrem a borda fina do vão) e folhas
  /** Batente num vão: `alongX` = a parede corre em x (n/s). */
  const jamb = (x: number, z: number, w: number, h: number, alongX: boolean) => {
    const t = 0.07;
    const d = WALL + 0.04;
    const g = new T.Group();
    g.position.set(x, 0, z);
    if (!alongX) g.rotation.y = Math.PI / 2;
    base.box(t, h, d, frame, g, -w / 2 - t / 2, h / 2, 0, { chamfer: 0.01 });
    base.box(t, h, d, frame, g, w / 2 + t / 2, h / 2, 0, { chamfer: 0.01 });
    base.box(w + 2 * t, t, d, frame, g, 0, h + t / 2, 0, { chamfer: 0.01 });
    pieces.add(g);
    return g;
  };
  /** Folha de porta com dobradiça à esquerda de quem entra; `open` em radianos (0 = fechada). */
  const leaf = (x: number, z: number, w: number, alongX: boolean, open: number, swing: 1 | -1) => {
    const g = new T.Group();
    g.position.set(x, 0, z);
    g.rotation.y = alongX ? 0 : Math.PI / 2;
    const hinge = new T.Group();
    hinge.position.set(-w / 2, 0, 0);
    hinge.rotation.y = open * swing;
    g.add(hinge);
    base.box(w - 0.01, DOOR_H, 0.045, wood, hinge, w / 2, DOOR_H / 2, 0, { chamfer: 0.006, uv: { mode: "face" } });
    base.box(0.03, 0.03, 0.12, brass, hinge, w - 0.1, 1.0, 0, { chamfer: 0.008 });
    pieces.add(g);
    return g;
  };
  /** Bandeira de vidro aramado sobre a porta (travessa + vidro), no vão de 2,4 m do corredor. */
  const transom = (x: number, z: number, w: number, alongX: boolean, top: number) => {
    const g = new T.Group();
    g.position.set(x, 0, z);
    if (!alongX) g.rotation.y = Math.PI / 2;
    base.box(w, 0.05, WALL, frame, g, 0, DOOR_H + 0.025, 0);
    const pane = base.mesh(new T.PlaneGeometry(w, top - DOOR_H - 0.05), glass, g, 0, (top + DOOR_H + 0.05) / 2, 0, { cast: false });
    pane.userData.dynamic = true;
    pieces.add(g);
  };
  /** Número de latão na porta (o 12 mais polido). */
  const number = (x: number, z: number, alongX: boolean, face: 1 | -1) => {
    const g = new T.Group();
    g.position.set(x, 1.55, z + (alongX ? face * 0.03 : 0));
    if (!alongX) g.position.x += face * 0.03;
    base.box(0.1, 0.06, 0.008, brass, g, 0, 0, 0, { chamfer: 0.002 });
    pieces.add(g);
  };

  const corridorDoors: { n: string; x: number; open: number }[] = [
    { n: "7", x: (QUARTOS["7"].minX + QUARTOS["7"].maxX) / 2, open: 0 },
    { n: "8", x: (QUARTOS["8"].minX + QUARTOS["8"].maxX) / 2, open: 0 },
    { n: "9", x: (QUARTOS["9"].minX + QUARTOS["9"].maxX) / 2, open: 1.35 },
    { n: "10", x: (QUARTOS["10"].minX + QUARTOS["10"].maxX) / 2, open: 1.2 },
  ];
  for (const d of corridorDoors) {
    jamb(d.x, CORREDOR.minZ, 0.9, 2.4, true);
    transom(d.x, CORREDOR.minZ, 0.9, true, 2.4);
    // a folha abre para dentro do quarto (−z)
    leaf(d.x, CORREDOR.minZ, 0.9, true, d.open, -1);
    number(d.x + 0.25, CORREDOR.minZ, true, 1);
  }
  // o 11 (parede sul do corredor), o 12 (fim leste: a corrente segura a 8 cm)
  jamb(5, CORREDOR.maxZ, 0.9, 2.4, true);
  transom(5, CORREDOR.maxZ, 0.9, true, 2.4);
  leaf(5, CORREDOR.maxZ, 0.9, true, 1.3, 1);
  number(5 - 0.25, CORREDOR.maxZ, true, -1);
  jamb(CORREDOR.maxX, -6.65, 0.9, 2.4, false);
  transom(CORREDOR.maxX, -6.65, 0.9, false, 2.4);
  // solta do lote: a corrente segura a 8 cm no agora; na noite 3 (a viagem) ela está aberta
  const door12Leaf = leaf(CORREDOR.maxX, -6.65, 0.9, false, 0.09, -1);
  door12Leaf.userData.dynamic = true;
  const door12 = door12Leaf.children[0];
  number(CORREDOR.maxX, -6.65 + 0.25, false, -1);
  // passagens largas: saguão ↔ corredor, corredor ↔ sala de leitura; a porta da portaria (dupla, fechada)
  jamb(0, CORREDOR.maxZ, 1.2, 2.4, true);
  jamb(CORREDOR.minX, -6.65, 1.1, 2.4, false);
  jamb(0, SAGUAO.maxZ, 1.2, 2.4, true);
  leaf(-0.3, SAGUAO.maxZ, 0.6, true, 0, 1);
  leaf(0.3, SAGUAO.maxZ, 0.6, true, 0, 1);
  // janelas-porta da sacada (o 11 aberta, o 12 fechada e solta: muda com a viagem)
  jamb(QUARTOS["11"].maxX, -4.45, 0.8, WINDOW_H, false);
  jamb(8.6, QUARTOS["12"].maxZ, 0.8, WINDOW_H, true);
  const window12 = new T.Group();
  window12.name = "janela-12";
  window12.position.set(8.6, 0, QUARTOS["12"].maxZ);
  window12.userData.dynamic = true;
  for (const sx of [-1, 1] as const) {
    const sash = new T.Group();
    sash.position.set(sx * 0.4, 0, 0);
    base.box(0.04, WINDOW_H, 0.05, frame, sash, -sx * 0.02, WINDOW_H / 2, 0);
    base.box(0.4, 0.06, 0.05, frame, sash, -sx * 0.2, 0.03, 0);
    base.box(0.4, 0.05, 0.05, frame, sash, -sx * 0.2, WINDOW_H - 0.025, 0);
    base.mesh(new T.PlaneGeometry(0.36, WINDOW_H - 0.12), glass, sash, -sx * 0.2, WINDOW_H / 2, 0, { cast: false });
    window12.add(sash);
  }
  pieces.add(window12);
  // janelas do vale (9, 10) e o vidro da piscina: caixilho e vidro
  for (const n of ["9", "10"] as const) {
    const x = (QUARTOS[n].minX + QUARTOS[n].maxX) / 2;
    jamb(x, QUARTOS[n].minZ, NORTH_WINDOW.w, NORTH_WINDOW.sill + NORTH_WINDOW.h, true);
    base.box(NORTH_WINDOW.w + 0.1, 0.05, 0.24, darkWood, pieces, x, NORTH_WINDOW.sill - 0.025, QUARTOS[n].minZ + 0.04);
    const pane = base.mesh(new T.PlaneGeometry(NORTH_WINDOW.w, NORTH_WINDOW.h), glass, pieces, x, NORTH_WINDOW.sill + NORTH_WINDOW.h / 2, QUARTOS[n].minZ - 0.02, { cast: false });
    pane.userData.dynamic = true;
  }
  {
    const pz = (POOL_GLASS.z0 + POOL_GLASS.z1) / 2;
    const pw = POOL_GLASS.z1 - POOL_GLASS.z0;
    jamb(SAGUAO.minX, pz, pw, POOL_GLASS.top, false);
    const pane = base.mesh(new T.PlaneGeometry(pw, POOL_GLASS.top - POOL_GLASS.sill), glass, pieces, SAGUAO.minX - 0.02, (POOL_GLASS.top + POOL_GLASS.sill) / 2, pz, { cast: false, ry: Math.PI / 2 });
    pane.userData.dynamic = true;
    for (let k = 1; k < 4; k++) base.box(0.05, POOL_GLASS.top - POOL_GLASS.sill, 0.06, frame, pieces, SAGUAO.minX, (POOL_GLASS.top + POOL_GLASS.sill) / 2, POOL_GLASS.z0 + (pw * k) / 4);
  }
  // 3. a grade baixa da sacada (sul e leste) e o peitoril
  for (const [x0, z0, x1, z1] of [
    [SACADA.minX, SACADA.maxZ, SACADA.maxX, SACADA.maxZ],
    [SACADA.maxX, SACADA.minZ, SACADA.maxX, SACADA.maxZ],
  ] as const) {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const along = x1 !== x0;
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    base.box(along ? len : 0.05, 0.05, along ? 0.05 : len, ironRail, pieces, cx, 0.95, cz, { chamfer: 0.01 });
    for (let k = 0; k <= Math.round(len / 0.14); k++) {
      const f = k / Math.round(len / 0.14);
      base.box(0.018, 0.92, 0.018, ironRail, pieces, along ? x0 + (x1 - x0) * f : cx, 0.46, along ? cz : z0 + (z1 - z0) * f);
    }
  }
  await step();

  // 4. arandelas do corredor (só uma acesa, perto do 12) e as lâmpadas dos abajures
  for (const x of [-4.6, -1.6, 1.6, SCONCE_LIT[0]]) {
    base.box(0.08, 0.16, 0.06, brass, pieces, x, 1.9, CORREDOR.maxZ - 0.04, { chamfer: 0.01 });
    base.box(0.14, 0.12, 0.12, shade, pieces, x, 2.0, CORREDOR.maxZ - 0.1, { chamfer: 0.02 });
  }
  const lit = new T.Mesh(own(new T.SphereGeometry(0.035, 10, 8)), bulbOn);
  lit.position.set(SCONCE_LIT[0], SCONCE_LIT[1], SCONCE_LIT[2]);
  lit.userData.dynamic = true;
  pieces.add(lit);
  for (const p of [READING_LAMP, LAMP_12, ...BEDSIDE]) {
    const bulb = new T.Mesh(own(new T.SphereGeometry(0.03, 10, 8)), bulbOn);
    bulb.position.set(p[0], p[1], p[2]);
    bulb.userData.dynamic = true;
    pieces.add(bulb);
    base.box(0.22, 0.16, 0.22, shade, pieces, p[0], p[1] + 0.06, p[2], { chamfer: 0.02 });
  }
  // pé do abajur de pé; criados-mudos sob as cabeceiras e o do 12
  base.box(0.04, READING_LAMP[1] - 0.1, 0.04, brass, pieces, READING_LAMP[0], (READING_LAMP[1] - 0.1) / 2, READING_LAMP[2]);
  for (const p of [LAMP_12, ...BEDSIDE]) base.box(0.42, p[1] - 0.06, 0.38, darkWood, pieces, p[0], (p[1] - 0.06) / 2, p[2], { chamfer: 0.012 });

  // 5. volumes dos móveis que a planta já colide: camas (estrado + colchão + coberta), estantes, mesa, piano, sofás cobertos
  const beds = FURNITURE.slice(0, 4);
  for (const b of beds) {
    const w = b.maxX - b.minX;
    const d = b.maxZ - b.minZ;
    const cx = (b.minX + b.maxX) / 2;
    const cz = (b.minZ + b.maxZ) / 2;
    base.box(w, 0.32, d, darkWood, pieces, cx, 0.16, cz, { chamfer: 0.015 });
    base.box(w - 0.08, 0.18, d - 0.1, sheet, pieces, cx, 0.41, cz, { chamfer: 0.04 });
    base.box(w - 0.02, 0.05, d * 0.62, cloth, pieces, cx, 0.52, cz + (cz < -7 ? 0.32 : -0.32), { chamfer: 0.02 });
  }
  const [shelvesN, shelvesW, table, piano, sofa] = FURNITURE.slice(4);
  base.box(shelvesN.maxX - shelvesN.minX, 2.6, shelvesN.maxZ - shelvesN.minZ, darkWood, pieces, (shelvesN.minX + shelvesN.maxX) / 2, 1.3, (shelvesN.minZ + shelvesN.maxZ) / 2, { chamfer: 0.01 });
  base.box(shelvesW.maxX - shelvesW.minX, 2.6, shelvesW.maxZ - shelvesW.minZ, darkWood, pieces, (shelvesW.minX + shelvesW.maxX) / 2, 1.3, (shelvesW.minZ + shelvesW.maxZ) / 2, { chamfer: 0.01 });
  base.box(table.maxX - table.minX, 0.05, table.maxZ - table.minZ, darkWood, pieces, (table.minX + table.maxX) / 2, 0.74, (table.minZ + table.maxZ) / 2, { chamfer: 0.01 });
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const)
    base.box(0.05, 0.72, 0.05, darkWood, pieces, (table.minX + table.maxX) / 2 + sx * ((table.maxX - table.minX) / 2 - 0.06), 0.36, (table.minZ + table.maxZ) / 2 + sz * ((table.maxZ - table.minZ) / 2 - 0.06));
  base.box(piano.maxX - piano.minX, 1.25, piano.maxZ - piano.minZ, kit.phong({ color: 0x141010, shininess: 50, specular: 0x262626 }), pieces, (piano.minX + piano.maxX) / 2, 0.625, (piano.minZ + piano.maxZ) / 2, { chamfer: 0.02 });
  base.box(sofa.maxX - sofa.minX, 0.82, sofa.maxZ - sofa.minZ, sheet, pieces, (sofa.minX + sofa.maxX) / 2, 0.41, (sofa.minZ + sofa.maxZ) / 2, { chamfer: 0.12 });
  // a lareira fria da sala de leitura (parede sul, sem colisão própria: encostada)
  base.box(1.2, 1.05, 0.32, kit.phong({ color: 0x5a5650, shininess: 6 }), pieces, -9.5, 0.525, LEITURA.maxZ - 0.17, { chamfer: 0.02 });
  base.box(0.7, 0.55, 0.05, kit.phong({ color: 0x0c0a08 }), pieces, -9.5, 0.34, LEITURA.maxZ - 0.33);
  await step();

  // 6. caixas de acerto (invisíveis, soltas): a porta da portaria, as portas 7, 8, 12 e a janela do 12
  const hitMat = own(new T.MeshBasicMaterial({ visible: false }));
  const hit = (name: string, w: number, h: number, d: number, x: number, y: number, z: number) => {
    const mesh = new T.Mesh(own(new T.BoxGeometry(w, h, d)), hitMat);
    mesh.name = name;
    mesh.position.set(x, y, z);
    mesh.userData.interactive = true;
    root.add(mesh);
    return mesh;
  };
  const hits = {
    portaria: hit("porta-portaria", 1.2, 2.1, 0.2, 0, 1.05, SAGUAO.maxZ - 0.05),
    door7: hit("porta-7", 0.9, 2.1, 0.2, corridorDoors[0].x, 1.05, CORREDOR.minZ + 0.05),
    door8: hit("porta-8", 0.9, 2.1, 0.2, corridorDoors[1].x, 1.05, CORREDOR.minZ + 0.05),
    door12: hit("porta-12", 0.2, 2.1, 0.9, CORREDOR.maxX - 0.05, 1.05, -6.65),
    window12: hit("janela-12", 0.8, 2.1, 0.2, 8.6, 1.05, QUARTOS["12"].maxZ + 0.08),
  };

  // 6b. os cantos (E2): poltronas, o casaco do 9, o cinzeiro do 10, o livro e a mala do 11, as lombadas
  const cantos = buildAlaPieces(base, pieces);
  await step();

  // 7. os fatos (E4): soltos do lote (interativos), com a luz assada deles na pose de repouso
  const packMat = kit.phong({ color: 0xb8322a, shininess: 18, specular: 0x202020 });
  const photoMat = kit.phong({ color: 0xd8d2c4, shininess: 4 });
  const typeMat = kit.phong({ color: 0x1e2422, shininess: 40, specular: 0x303030 });
  const fact = (name: string, mesh: THREE.Mesh) => {
    mesh.name = name;
    mesh.userData.interactive = true;
    root.add(mesh);
    return mesh;
  };
  const onStand = (p: readonly number[], dx: number, dz: number) => [p[0] + dx, p[1] - 0.05, p[2] + dz] as const;
  const pack = (p: readonly number[], ry: number) => {
    const [x, y, z] = onStand(p, -0.11, 0.08);
    return base.box(0.055, 0.085, 0.022, packMat, new T.Group(), x, y + 0.012, z, { chamfer: 0.003, ry, rx: -Math.PI / 2 });
  };
  const facts = {
    maco9: fact("maco-9", pack(BEDSIDE[0], 0.4)),
    maco10: fact("maco-10", pack(BEDSIDE[1], -0.7)),
    maco11: fact("maco-11", pack(BEDSIDE[2], 1.9)),
    foto: fact("foto-3x4", base.box(0.03, 0.004, 0.04, photoMat, new T.Group(), BEDSIDE[1][0] + 0.1, BEDSIDE[1][1] - 0.048, BEDSIDE[1][2] + 0.1, { ry: 0.3, cast: false })),
    // o 12: o bilhete em cima da cama (a coberta) e o relógio de cabeceira ao lado do abajur
    bilhete: fact("bilhete-12", base.box(0.15, 0.003, 0.2, photoMat, new T.Group(), (beds[3].minX + beds[3].maxX) / 2 - 0.1, 0.56, (beds[3].minZ + beds[3].maxZ) / 2 + 0.35, { ry: 0.25, cast: false })),
    clock12: fact("relogio-12", base.box(0.12, 0.08, 0.06, typeMat, new T.Group(), LAMP_12[0] - 0.04, LAMP_12[1] - 0.02, LAMP_12[2] - 0.14, { chamfer: 0.01, ry: -1.2 })),
    typewriter: fact("maquina", base.box(0.34, 0.12, 0.3, typeMat, new T.Group(), (table.minX + table.maxX) / 2, 0.83, (table.minZ + table.maxZ) / 2, { chamfer: 0.03, ry: -0.2 })),
  };

  fixtures.add(pieces);
  return {
    facts,
    door12,
    coat12: cantos.coat12,
    hits,
    window12,
    finish() {
      for (const { batch } of lots) batch.build(root);
    },
  };
}
