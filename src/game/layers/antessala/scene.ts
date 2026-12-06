import type * as THREE from "three";
import { bakeVertexLight, type BakeOptions } from "../../render/bake";
import { registerGlow } from "../../interaction/glow";
import { bakeAtRest, compactMaterialGroups, createStaticBatch, materialRanges } from "../../render/batch";
import { buildCeiling, buildFloor, buildLamp, buildSkirting, buildWalls, roomLattice, type Maker, type RoomSpec, type RugParts } from "../../render/kit";
import { protoColor } from "../../render/materials";
import { mergeGeometries, type MergePart } from "../../render/slab";
import {
  BASEMENT_DOOR,
  COUNTER,
  COUNTER_RETURN,
  FLOOR_ORIGIN,
  FLUORESCENTS,
  HEATER_GLOW,
  LAMP,
  NORTH_DOOR,
  ROOM,
  SOUTH_DOOR,
  WALL_BAND,
  WINDOW,
  type WindowLight,
} from "./places";
import { buildBasementDoor, type BasementDoorParts } from "./models/basementDoor";
import { buildAnnex } from "./annex.scene";
import { buildCardReader, type CardReaderParts } from "./models/cardReader";
import { buildClock, RELIC_SEAT, type ClockParts } from "./models/clock";
import { buildRelic, RELIC, type RelicParts } from "./models/relic";
import { buildDrawerContents, type WindingParts } from "./models/winding";
import { buildCoatRack, type CoatRackParts } from "./models/coatRack";
import { CAN_AT, COAT_AT, SEEDLING_AT, VITRINE_AT } from "./models/fixtures";
import { buildSeedling, buildWateringCan, stage as seedlingStageFor, type CanParts, type SeedlingParts, type SeedlingStage } from "./models/seedling";
import { buildAntessalaVitrine, type AntessalaVitrineParts } from "./models/vitrine";
import { buildCorkboard, type CorkboardParts } from "./models/corkboard";
import { buildCounter, buildCounterDrawer, PADLOCK_AT } from "./models/counter";
import { buildGuestbook, type GuestbookParts } from "./models/guestbook";
import { buildLetter, type LetterParts } from "./models/letter";
import { buildMug, type MugParts } from "./models/mug";
import { GUESTBOOK_AT, LETTER_AT, MUG_AT, PHONE_DOCK, PHONE_SEAT, TYPEWRITER_AT } from "./models/onCounter";
import { createPhoneModel, type PhoneModel } from "../../player/phone";
import { buildPadlock, PADLOCK, WHEELS, wheelCenter } from "./models/padlock";
import { buildPhoneDock, type PhoneDockParts } from "./models/phoneDock";
import { buildPlaque, type PlaqueParts } from "./models/plaque";
import { buildHeater, type HeaterParts } from "./models/heater";
import { buildLivingRug, HEATER_AT, RADIO_AT, SHAPE_AT, SIDE_TABLE_AT, SOFA_AT, type LivingPose } from "./models/living";
import { buildRadio, type RadioParts } from "./models/radio";
import { buildSideTable, type SideTableParts } from "./models/sideTable";
import { buildSkateboard, type ShapeParts } from "./models/skateboard";
import { buildSneakers, type SneakerParts } from "./models/sneakers";
import { buildSofa, type SofaParts } from "./models/sofa";
import { buildTypewriter, type TypewriterParts } from "./models/typewriter";
import { CLOCK_AT, CORKBOARD_AT, PLAQUE_AT, READER_AT } from "./models/walls";
import { buildBasementOpening, buildCeilingFixtures, buildNorthDoor, buildPlaceholders, buildSouthDoor, buildWindow, shellMaterials } from "./shell";
import * as tx from "./textures";

/**
 * Cena da Antessala (B8, a casca vazia): piso, paredes, teto e rodapé pelo kit (`render/kit`, a partir do
 * `ANTESSALA_ROOM`), as portas, a janela, o vão do Porão, as fluorescentes e a lâmpada âmbar. O que é estático vai
 * para o lote (B3: uma malha por material, luz fixa e oclusão assadas no vértice); ficam soltos só a luminária (balança)
 * e os tubos da fluorescente da estranheza 1 (a B19 os acende), estes com a mesma luz fixa assada na pose de repouso
 * (`bakeAtRest`). As folhas da porta norte ficam no lote até a B17 (que as abre).
 */

/** Luzes (as da sala cinza, recalibradas na T6 para a luz física do 0.186; a lâmpada âmbar é a mesma peça). */
const LEGACY = Math.PI;
export const ANTESSALA_LIGHTS = {
  ambient: { color: 0x1e1c1a, intensity: 0.09 * LEGACY },
  hemi: { sky: 0x3a4452, ground: 0x22170e, intensity: 0.065 * LEGACY },
  lamp: { color: 0xffb062, intensity: 1.4 * LEGACY, distance: 7, angle: 0.88, penumbra: 0.45, decay: 1 },
  fill: { color: 0xffa860, intensity: 0.1 * LEGACY, distance: 5, decay: 1.2 },
} as const;

/**
 * Sombra da lâmpada âmbar (Ruling 9, receita da T6). Receptores: o tampo do balcão a 0,86 m da lâmpada (texel ≈
 * 2·0,86·tan 0,88/1024 ≈ 2,0 mm) e o piso a 1,86 m (≈ 4,4 mm), até ~3 m nas paredes (≈ 7 mm). `normalBias` 0,0045 ≈
 * 1 texel no piso sob a lâmpada e ≈ 2,2 no tampo: o mesmo da cinza (provado sem acne e com a sombra do objeto baixo
 * encostada); conferido aqui pelo e2e com o placeholder fino no balcão.
 */
export const LAMP_SHADOW = { mapSize: 1024, near: 0.5, far: 6, bias: -0.0005, normalBias: 0.0045 } as const;

/** Luz da janela por estado (o céu que entra): cor e força da luz de área assada. */
export const WINDOW_FILL: Record<WindowLight, { color: number; intensity: number; patio: number }> = {
  dia: { color: 0xa7b6c4, intensity: 1.15, patio: 0.5 },
  entardecer: { color: 0x7d8ca8, intensity: 0.55, patio: 0.25 },
  noite: { color: 0x5878a6, intensity: 0.42, patio: 0.18 },
};

/** Caixas de oclusão do estar: um pouco para dentro das pegadas (os vértices das peças ficam sobre a pele, não dentro). */
const SOFA_BOX = { x0: SOFA_AT.x - 0.38, x1: SOFA_AT.x + 0.38, z0: SOFA_AT.z - 0.84, z1: SOFA_AT.z + 0.84 } as const;
const HEATER_BOX = { x0: HEATER_AT.x - 0.22, x1: HEATER_AT.x + 0.22, z0: HEATER_AT.z - 0.15, z1: HEATER_AT.z + 0.15 } as const;

const W = ROOM.maxX - ROOM.minX;
const D = ROOM.maxZ - ROOM.minZ;
const span = (a: number, b: number) => ({ center: (a + b) / 2, width: b - a });

/** Planta da Antessala para o kit: 4,5 × 5,0 × 2,6 m, os quatro vãos, a pintura de cada parede e o desgaste. */
export const ANTESSALA_ROOM: RoomSpec = {
  width: W,
  depth: D,
  height: ROOM.h,
  step: 0.2,
  band: WALL_BAND,
  seed: 4100,
  floorOrigin: FLOOR_ORIGIN,
  openings: [
    { wall: "n", ...span(NORTH_DOOR.x0, NORTH_DOOR.x1), height: NORTH_DOOR.top },
    { wall: "s", ...span(SOUTH_DOOR.x0, SOUTH_DOOR.x1), height: SOUTH_DOOR.top },
    { wall: "o", ...span(WINDOW.z0, WINDOW.z1), height: WINDOW.top - WINDOW.sill, sill: WINDOW.sill },
    { wall: "l", ...span(BASEMENT_DOOR.z0, BASEMENT_DOOR.z1), height: BASEMENT_DOOR.top },
  ],
  skin: {
    walls: {
      n: { key: "parede-n", draw: tx.drawWall(4201, W, tx.WALL_FEATURES.n) },
      s: { key: "parede-s", draw: tx.drawWall(4202, W, tx.WALL_FEATURES.s, 10) },
      o: { key: "parede-o", draw: tx.drawWall(4203, D, tx.WALL_FEATURES.o, 16) },
      l: { key: "parede-l", draw: tx.drawWall(4204, D, tx.WALL_FEATURES.l, 9) },
    },
    wear: tx.drawFloorWear,
    ceiling: tx.drawCeiling(FLUORESCENTS),
  },
};

/** Grade comum da Antessala (piso, paredes e teto casam nela, com as juntas do granilite). */
export const LATTICE = roomLattice(ANTESSALA_ROOM);

/**
 * Luz fixa assada (B3): o ambiente e o hemisfério de `ANTESSALA_LIGHTS`, a oclusão dos cantos e do pé das paredes, o
 * calor do aquecedor (laranja, perto do sofá), o frio do pátio que entra pela porta de vidro e a JANELA como luz de
 * área (o céu do lago, na cor e força do estado da hora). A lâmpada âmbar (com sombra) e o preenchimento dela
 * balançam: ficam dinâmicos. Os móveis (B9–B13) somam as caixas de oclusão deles quando chegarem.
 */
export function antessalaBake(light: WindowLight): BakeOptions {
  const L = ANTESSALA_LIGHTS;
  const win = WINDOW_FILL[light];
  const x = WINDOW.wallX;
  return {
    ambient: { color: L.ambient.color, intensity: L.ambient.intensity },
    hemi: { sky: L.hemi.sky, ground: L.hemi.ground, intensity: L.hemi.intensity },
    ao: {
      floorY: 0,
      ceilingY: ROOM.h,
      walls: { minX: ROOM.minX, maxX: ROOM.maxX, minZ: ROOM.minZ, maxZ: ROOM.maxZ },
      strength: 0.6,
      min: 0.35,
      // o balcão (B9): as duas caixas do corpo inteiro (tampo até o chão), para o piso em volta escurecer junto dele
      boxes: [
        { min: { x: COUNTER.x0, y: 0, z: COUNTER.z0 }, max: { x: COUNTER.x1, y: COUNTER.top, z: COUNTER.z1 } },
        { min: { x: COUNTER_RETURN.x0, y: 0, z: COUNTER_RETURN.z0 }, max: { x: COUNTER_RETURN.x1, y: COUNTER.top, z: COUNTER_RETURN.z1 } },
        // o estar (B12): o sofá (a pegada dele, do chão ao topo das almofadas de encosto) e o aquecedor (a carcaça)
        { min: { x: SOFA_BOX.x0, y: 0, z: SOFA_BOX.z0 }, max: { x: SOFA_BOX.x1, y: 0.86, z: SOFA_BOX.z1 } },
        { min: { x: HEATER_BOX.x0, y: 0, z: HEATER_BOX.z0 }, max: { x: HEATER_BOX.x1, y: 0.56, z: HEATER_BOX.z1 } },
      ],
    },
    fills: [
      { pos: [HEATER_GLOW.x, HEATER_GLOW.y, HEATER_GLOW.z], color: 0xff6a24, intensity: 1.1 * LEGACY, range: 3, decay: 1.5 },
      { pos: [0, 2.3, ROOM.maxZ + 0.9], color: 0x50627a, intensity: win.patio * LEGACY, range: 5, decay: 1.5 },
    ],
    areas: [
      {
        corners: [
          [x, WINDOW.sill, WINDOW.z0],
          [x, WINDOW.sill, WINDOW.z1],
          [x, WINDOW.top, WINDOW.z1],
          [x, WINDOW.top, WINDOW.z0],
        ],
        normal: [1, 0, 0],
        color: win.color,
        intensity: win.intensity,
      },
    ],
  };
}

/**
 * Caixas cinza de debug (`?debug=1&placeholders=1`) dos objetos que ainda não existem. A sala está toda modelada (B9–B13): a lista
 * ficou vazia, o gancho continua para as camadas e as tarefas que ainda venham (y em metros).
 */
export const PLACEHOLDERS: readonly { id: string; x0: number; x1: number; z0: number; z1: number; y0: number; y1: number }[] = [];

export type AntessalaScene = {
  lamp: THREE.SpotLight;
  lampPivot: THREE.Group;
  /** Névoa da janela: a camada desliza o `offset` (nunca redesenha). */
  mist: THREE.Texture;
  northLeaves: THREE.Group[];
  /** Gancho da estranheza 1 (B19): a calha marcada e o material dos tubos dela (emissivo 0 = apagada). */
  oddity: { fixture: THREE.Group; tube: THREE.MeshPhongMaterial };
  light: WindowLight;
  /** Modo blockout (V0.2.2): o espelho que põe as caixas cinza na pose dos objetos reais a cada quadro (ausente no jogo normal). */
  blockout?: { sync(): void };
  /** O que há sobre o balcão (B10): as peças de cada objeto, para as interações (B16) e as estranhezas (B19) agirem nelas. */
  props: { typewriter: TypewriterParts; guestbook: GuestbookParts; mug: MugParts; letter: LetterParts; dock: PhoneDockParts; phone: PhoneModel };
  /** As peças de parede (B11): o pêndulo e a portinhola do relógio, o LED do leitor e a folha do Porão são soltos (B16/B18/B19 os usam). */
  walls: { clock: ClockParts; corkboard: CorkboardParts; plaque: PlaqueParts; reader: CardReaderParts; basementDoor: BasementDoorParts };
  /** O canto do estar (B12): o rádio e o shape (o `deck` é solto) são os que a B16 mexe; o resto é estático (no lote). */
  living: { rug: RugParts; sofa: SofaParts; sideTable: SideTableParts; radio: RadioParts; heater: HeaterParts; shape: ShapeParts; sneakers: SneakerParts };
  /** O lado sul/leste e o parapeito (B13): o cabideiro com o casaco e o chapéu, a vitrine e a muda com o regador (a B20 troca o estágio com `seedling.setStage`). */
  fixtures: { coatRack: CoatRackParts; vitrine: AntessalaVitrineParts; seedling: SeedlingParts; can: CanParts };
  /** Para as interações (B16): o celular na base (esconde ao pegar), a gaveta e o cadeado, e a caixa de acerto de cada objeto estático. */
  parts: { seat: THREE.Group; drawer: THREE.Group; padlock: ReturnType<typeof buildPadlock>; hits: Record<string, THREE.Object3D>; winding: WindingParts; relic: RelicParts; lockPieces: THREE.Object3D[]; lockShackle: THREE.Object3D };
};

/** Caixa de acerto invisível por objeto estático (id → malha). Material `visible: false`: nada desenha, a mira acerta. */
function buildHitBoxes(m: Maker, root: THREE.Group, targets: Record<string, THREE.Object3D>, empty: Record<string, { obj: THREE.Object3D; size: [number, number, number]; offset: [number, number, number] }> = {}): Record<string, THREE.Object3D> {
  const { T, own } = m;
  const material = own(new T.MeshBasicMaterial({ visible: false }));
  root.updateMatrixWorld(true);
  const out: Record<string, THREE.Object3D> = {};
  for (const [id, obj] of Object.entries(targets)) {
    const box = new T.Box3().setFromObject(obj);
    if (box.isEmpty()) continue;
    // o sofá é um bloco grande e baixo: a caixa não pode tapar os All Star do canto sul (a mira vem de cima, do lugar do sofá)
    if (id === "sofa") box.max.z -= 0.25;
    // a janela só pelo vidro de cima: a muda e o regador estão no peitoril, dentro do vão
    if (id === "janela") box.min.y = Math.max(box.min.y, 1.5);
    const size = box.getSize(new T.Vector3());
    const c = box.getCenter(new T.Vector3());
    const mesh = new T.Mesh(own(new T.BoxGeometry(Math.max(size.x, 0.04), Math.max(size.y, 0.04), Math.max(size.z, 0.04))), material);
    mesh.position.copy(c);
    mesh.name = `alvo:${id}`;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    root.add(mesh);
    out[id] = mesh;
  }
  // marcadores sem geometria (o casaco e o chapéu moram no corpo do cabideiro): a caixa é filha do marcador, no tamanho dado
  for (const [id, { obj, size, offset }] of Object.entries(empty)) {
    const mesh = new T.Mesh(own(new T.BoxGeometry(...size)), material);
    mesh.position.set(...offset);
    mesh.name = `alvo:${id}`;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    obj.add(mesh);
    out[id] = mesh;
  }
  return out;
}

/**
 * Brilho das caixas de acerto: guarda as malhas de cada peça antes do lote; a função devolvida (depois do lote) registra
 * a peça (as malhas que ficaram soltas nela brilham direto) e a "casca" do que o lote levou: a mesma superfície, com os
 * materiais do lote e a mesma luz assada (nenhum programa novo), montada na 1ª mira e desenhada apenas enquanto brilha.
 * Mora no `root` da cena, fora dos `roots` dos objetos (senão a caixa deles cresceria depois da 1ª mira), e não tem
 * raio: a mira continua sendo da caixa.
 */
function prepareGlow(
  m: Maker,
  root: THREE.Object3D,
  bake: BakeOptions,
  hits: Record<string, THREE.Object3D>,
  pieces: Record<string, THREE.Object3D>,
  slices: Record<string, { mesh: THREE.Mesh; range: { start: number; count: number } }>,
): () => void {
  const { T, own } = m;
  type Taken = { mesh: THREE.Mesh; matrix: THREE.Matrix4; range?: { start: number; count: number } };
  root.updateWorldMatrix(true, false);
  const toRoot = root.matrixWorld.clone().invert();
  const before = Object.entries(pieces).flatMap(([id, source]) => {
    const hit = hits[id];
    if (!hit) return [];
    const meshes: Taken[] = [];
    const take = (mesh: THREE.Mesh, range?: Taken["range"]) => {
      mesh.updateWorldMatrix(true, false);
      meshes.push({ mesh, matrix: toRoot.clone().multiply(mesh.matrixWorld), range });
    };
    source.updateWorldMatrix(true, true);
    source.traverse((n) => {
      const mesh = n as THREE.Mesh;
      if (mesh.isMesh && mesh !== hit) take(mesh);
    });
    const slice = slices[id];
    if (slice) take(slice.mesh, slice.range);
    return [{ id, hit, source, meshes }];
  });
  return () => {
    for (const { id, hit, source, meshes } of before) {
      const gone = meshes.filter(({ mesh }) => !mesh.parent);
      let shell: THREE.Group | undefined;
      const build = () => {
        if (shell) return shell;
        // um pedaço por material de origem (e por sombra recebida), como no lote
        const buckets = new Map<string, { material: THREE.Material; recv: boolean; parts: MergePart[] }>();
        for (const { mesh, matrix, range } of gone) {
          const geo = mesh.geometry as THREE.BufferGeometry;
          const total = geo.index ? geo.index.count : geo.getAttribute("position").count;
          const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const r of range ? [{ material: 0, ...range }] : materialRanges(Array.isArray(mesh.material) ? geo.groups : [], total)) {
            const material = list[r.material];
            if (!material) continue;
            const key = `${material.uuid}|${mesh.receiveShadow ? 1 : 0}`;
            const bucket = buckets.get(key) ?? { material, recv: mesh.receiveShadow, parts: [] };
            bucket.parts.push({ geo, matrix, range: { start: r.start, count: r.count } });
            buckets.set(key, bucket);
          }
        }
        shell = new T.Group();
        shell.name = `brilho:${id}`;
        shell.visible = false;
        for (const bucket of buckets.values()) {
          const geometry = own(mergeGeometries(T, bucket.parts));
          const material = m.kit.baked(bucket.material);
          if (material.userData.bakedLight === true) bakeVertexLight(T, geometry, bake);
          const mesh = new T.Mesh(geometry, material);
          mesh.receiveShadow = bucket.recv;
          mesh.renderOrder = 1;
          mesh.raycast = () => {};
          shell.add(mesh);
        }
        // a geometria já está no espaço do `root`, como a do lote
        root.add(shell);
        shell.updateMatrixWorld(true);
        return shell;
      };
      registerGlow(hit, { source, shell: gone.length > 0 ? build : undefined });
    }
  };
}

/**
 * As rodas do cadeado são um `InstancedMesh` (o `bakeAtRest` pula instâncias) e giram: a luz fixa vai na geometria
 * compartilhada como se TODA face olhasse para a frente (a que está à vista é a da frente), calculada num clone com as
 * normais em +z posto no meio das rodas, e o material passa a ser o gêmeo assado.
 */
function bakeWheels(m: Maker, padlock: ReturnType<typeof buildPadlock>, opts: Parameters<typeof bakeAtRest>[3]): void {
  const { T } = m;
  const geo = padlock.wheels.geometry.clone();
  const nor = geo.getAttribute("normal");
  for (let i = 0; i < nor.count; i++) nor.setXYZ(i, 0, 0, 1);
  const proxy = new T.Mesh(geo, padlock.wheels.material);
  const [cx, cy, cz] = wheelCenter(1.5);
  proxy.position.set(cx, cy, cz);
  padlock.root.add(proxy);
  bakeAtRest(T, [proxy], padlock.root.parent ?? padlock.root, opts);
  const baked = geo.getAttribute("color");
  if (baked) {
    padlock.wheels.geometry.setAttribute("color", baked.clone());
    padlock.wheels.material = proxy.material;
  }
  proxy.removeFromParent();
  geo.dispose();
}

/**
 * Teclas da máquina: um `InstancedMesh` também (o `bakeAtRest` o pula). A luz fixa vai na geometria compartilhada, calculada
 * num clone posto no meio do teclado (as 44 teclas recebem a mesma, a diferença entre elas é de milímetros).
 */
function bakeKeys(m: Maker, typewriter: TypewriterParts, space: THREE.Object3D, opts: Parameters<typeof bakeAtRest>[3]): void {
  const { T } = m;
  const geo = typewriter.keys.geometry.clone();
  const proxy = new T.Mesh(geo, typewriter.keys.material);
  const mid = typewriter.places[Math.floor(typewriter.places.length / 2)];
  proxy.position.set(mid.x, mid.y, mid.z);
  typewriter.root.add(proxy);
  bakeAtRest(T, [proxy], space, opts);
  const baked = geo.getAttribute("color");
  if (baked) {
    typewriter.keys.geometry.setAttribute("color", baked.clone());
    typewriter.keys.material = proxy.material;
  }
  proxy.removeFromParent();
  geo.dispose();
}

function buildLights(m: Maker, root: THREE.Object3D, lampPivot: THREE.Group, bulbY: number): THREE.SpotLight {
  const { T, own } = m;
  const L = ANTESSALA_LIGHTS;
  const ambient = own(new T.AmbientLight(protoColor(T, L.ambient.color), L.ambient.intensity));
  const hemi = own(new T.HemisphereLight(protoColor(T, L.hemi.sky), protoColor(T, L.hemi.ground), L.hemi.intensity));
  root.add(ambient, hemi);
  const lamp = own(new T.SpotLight(protoColor(T, L.lamp.color), L.lamp.intensity, L.lamp.distance, L.lamp.angle, L.lamp.penumbra, L.lamp.decay));
  lamp.name = "luz-principal";
  lamp.userData.mainLight = true;
  lamp.position.set(0, bulbY + 0.02, 0);
  const target = new T.Object3D();
  target.position.set(0, bulbY - 3, 0);
  lampPivot.add(lamp, target);
  lamp.target = target;
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(LAMP_SHADOW.mapSize, LAMP_SHADOW.mapSize);
  lamp.shadow.bias = LAMP_SHADOW.bias;
  lamp.shadow.normalBias = LAMP_SHADOW.normalBias;
  lamp.shadow.camera.near = LAMP_SHADOW.near;
  lamp.shadow.camera.far = LAMP_SHADOW.far;
  const fill = own(new T.PointLight(protoColor(T, L.fill.color), L.fill.intensity, L.fill.distance, L.fill.decay));
  fill.name = "luz-preenchimento";
  fill.position.set(0, bulbY + 0.12, 0);
  lampPivot.add(fill);
  return lamp;
}

/**
 * Monta a casca no `root` privado da camada (Ruling 7: nada aqui toca a cena), cedendo o quadro entre as partes.
 * `light`: o estado da janela (hora local, ou o de debug); `placeholders`: as caixas cinza de debug.
 */
export async function buildAntessalaScene(m: Maker, root: THREE.Group, step: () => Promise<void>, o: { light: WindowLight; placeholders: boolean; blockout?: boolean; seedlingStage?: SeedlingStage; hd?: boolean }): Promise<AntessalaScene> {
  const bake = antessalaBake(o.light);
  // Alta fidelidade (`o.hd`): sem as luzes do three e com nomes de lote estáveis; a luz vem assada (`hd.ts`, `hdLight.ts`).
  const batch = createStaticBatch(m.T, m.own, { material: (mat) => m.kit.baked(mat), bake, name: "antessala-lote", nameOf: o.hd ? (key) => `antessala:lote:${key}` : undefined });
  // blockout (V0.2.2): os modelos ficam soltos (sem lote) e o material deles vira invisível no fim; a casca (piso, paredes, teto, rodapé) segue no lote
  const toLot = (obj: THREE.Object3D) => {
    if (!o.blockout) batch.add(obj);
  };
  const floor = buildFloor(m, root, ANTESSALA_ROOM);
  batch.add(floor.mesh);
  if (floor.wear) batch.add(floor.wear);
  await step();
  for (const wall of buildWalls(m, root, ANTESSALA_ROOM)) batch.add(wall);
  batch.add(buildCeiling(m, root, ANTESSALA_ROOM));
  for (const piece of buildSkirting(m, root, ANTESSALA_ROOM)) batch.add(piece);
  await step();
  const mats = shellMaterials(m);
  const north = buildNorthDoor(m, mats);
  root.add(north.root);
  // as folhas abrem na B17: são `dynamic` (soltas do lote), com a luz assada na pose de repouso (`bakeAtRest` abaixo)
  toLot(north.root);
  // o térreo do episódio: a porta do pátio fica aberta para a varanda, e a copa e a varanda são montadas em volta
  const south = buildSouthDoor(m, mats, o.light, true);
  root.add(south);
  toLot(south);
  const annex = buildAnnex(m, root, mats);
  const roomBatch = (room: string) => createStaticBatch(m.T, m.own, { material: (mat) => m.kit.baked(mat), bake, name: `antessala-${room}`, nameOf: o.hd ? (key) => `antessala:lote:${room}:${key}` : undefined });
  const copaBatch = roomBatch("copa");
  const varandaBatch = roomBatch("varanda");
  for (const piece of annex.copaStatics) copaBatch.add(piece);
  for (const piece of annex.varandaStatics) varandaBatch.add(piece);
  await step();
  const win = buildWindow(m, mats, o.light);
  root.add(win.root);
  toLot(win.root);
  const basement = buildBasementOpening(m, mats);
  root.add(basement);
  toLot(basement);
  const ceiling = buildCeilingFixtures(m, mats);
  root.add(ceiling.root);
  toLot(ceiling.root);
  await step();
  // fio um pouco mais grosso que o da cinza: na sala maior ele fica longe e sumiria entre as linhas do PSX
  const { pivot, bulbY } = buildLamp(m, LAMP.x, ROOM.h, LAMP.z, LAMP.bulbY, { cord: 0.006 });
  pivot.userData.dynamic = true;
  root.add(pivot);
  const lamp = o.hd ? m.own(new m.T.SpotLight(0xffffff, 0)) : buildLights(m, root, pivot, bulbY);
  // balcão em L: o corpo e o tampo vão para o lote; a gaveta e o cadeado (as rodas giram) ficam soltos, `dynamic`
  const counter = buildCounter(m);
  root.add(counter.root);
  toLot(counter.root);
  const drawer = buildCounterDrawer(m);
  root.add(drawer);
  const padlock = buildPadlock(m);
  padlock.root.position.set(PADLOCK_AT.x, PADLOCK_AT.y, PADLOCK_AT.z);
  padlock.root.rotation.y = PADLOCK_AT.ry;
  root.add(padlock.root);
  const winding = buildDrawerContents(m, drawer);
  // alvos do painel de foco do cadeado (B18): uma caixa invisível por roda (um pouco à frente, para o raio pegar) e uma na argola
  const lockMat = m.own(new m.T.MeshBasicMaterial({ visible: false }));
  const lockPieces: THREE.Object3D[] = [];
  for (let i = 0; i < WHEELS; i++) {
    const [wx, wy, wz] = wheelCenter(i);
    const box = new m.T.Mesh(m.own(new m.T.BoxGeometry(PADLOCK.wheel.pitch * 0.94, PADLOCK.wheel.r * 2.2, PADLOCK.wheel.r * 2.2)), lockMat);
    box.position.set(wx, wy, wz + 0.006);
    box.name = `alvo:roda-${i}`;
    box.castShadow = false;
    box.receiveShadow = false;
    padlock.root.add(box);
    lockPieces.push(box);
  }
  const lockShackle = new m.T.Mesh(m.own(new m.T.BoxGeometry(PADLOCK.shackle.legX * 2.3, 0.024, 0.016)), lockMat);
  lockShackle.position.set(0, PADLOCK.shackle.topY - 0.004, 0);
  lockShackle.name = "alvo:argola";
  lockShackle.castShadow = false;
  lockShackle.receiveShadow = false;
  padlock.root.add(lockShackle);
  await step();
  // sobre o balcão (B10): a máquina, o livro, a caneca e a carta ficam soltos (a B16 os torna interativos, a B19 mexe na caneca
  // e na folha) com a luz fixa assada onde estão; a base do celular e o fio são estáticos e vão para o lote
  const place = (obj: THREE.Object3D, at: { x: number; y: number; z: number; ry: number }) => {
    obj.position.set(at.x, at.y, at.z);
    obj.rotation.y = at.ry;
    root.add(obj);
  };
  const typewriter = buildTypewriter(m);
  place(typewriter.root, TYPEWRITER_AT);
  const guestbook = buildGuestbook(m);
  place(guestbook.root, GUESTBOOK_AT);
  const mug = buildMug(m);
  place(mug.root, MUG_AT);
  const letter = buildLetter(m);
  place(letter.root, LETTER_AT);
  const dock = buildPhoneDock(m);
  place(dock.root, PHONE_DOCK);
  toLot(dock.root);
  // o aparelho na base (B15), fechado e solto do lote (a B16 liga o "pegar" e o esconde daqui)
  const phone = createPhoneModel(m.T, m.kit);
  phone.root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) {
      m.own((o as THREE.Mesh).geometry);
      // o modelo fixa castShadow=false (certo na mão); pousado na base, na sala, projeta sombra no tampo
      (o as THREE.Mesh).castShadow = true;
    }
  });
  const seat = new m.T.Group();
  seat.name = "celular-na-base";
  seat.userData.dynamic = true;
  place(seat, PHONE_DOCK);
  phone.root.position.set(PHONE_SEAT.local.x, PHONE_SEAT.local.y, PHONE_SEAT.local.z);
  phone.root.rotation.x = -PHONE_SEAT.lean;
  seat.add(phone.root);
  await step();
  // peças de parede (B11): o relógio, o quadro e o leitor na parede norte, a placa na sul. O estático vai para o lote; o pêndulo
  // e a portinhola do relógio, o LED do leitor e a folha do Porão ficam soltos (a B16/B18/B19 mexem neles)
  const wallPose = (obj: THREE.Object3D, at: { x: number; y: number; z: number; ry: number }) => {
    obj.position.set(at.x, at.y, at.z);
    obj.rotation.y = at.ry;
    root.add(obj);
  };
  const clock = buildClock(m);
  wallPose(clock.root, CLOCK_AT);
  toLot(clock.root);
  const corkboard = buildCorkboard(m);
  wallPose(corkboard.root, CORKBOARD_AT);
  toLot(corkboard.root);
  const plaque = buildPlaque(m);
  wallPose(plaque.root, PLAQUE_AT);
  toLot(plaque.root);
  const reader = buildCardReader(m);
  wallPose(reader.root, READER_AT);
  toLot(reader.root);
  const basementDoor = buildBasementDoor(m, mats);
  root.add(basementDoor.root);
  // a porta de madeira agora leva à copa: fica aberta, encostada na parede da portaria
  basementDoor.hinge.rotation.y = -1.75;
  await step();
  // o canto do estar (B12): tapete, sofá com a manta, mesinha, aquecedor, os pinos do shape e os All Star são estáticos (lote); o
  // rádio e a tábua do shape ficam soltos (a B16 pega um e vira o outro) com a luz fixa assada onde estão
  const pose = (obj: THREE.Object3D, at: LivingPose) => {
    obj.position.set(at.x, at.y, at.z);
    obj.rotation.set(at.rx ?? 0, at.ry, at.rz ?? 0);
    root.add(obj);
  };
  const rug = buildLivingRug(m);
  root.add(rug.root);
  toLot(rug.root);
  const sofa = buildSofa(m);
  pose(sofa.root, SOFA_AT);
  toLot(sofa.root);
  const sideTable = buildSideTable(m);
  pose(sideTable.root, SIDE_TABLE_AT);
  toLot(sideTable.root);
  const radio = buildRadio(m);
  pose(radio.root, RADIO_AT);
  const heater = buildHeater(m);
  pose(heater.root, HEATER_AT);
  toLot(heater.root);
  const shape = buildSkateboard(m);
  pose(shape.root, SHAPE_AT);
  toLot(shape.root);
  const sneakers = buildSneakers(m);
  root.add(sneakers.root);
  toLot(sneakers.root);
  await step();
  // o lado sul/leste e o parapeito (B13): o cabideiro com o casaco e o chapéu, a vitrine (com o vidro) e o vaso e o regador são estáticos
  // (lote); só as plantas da muda ficam soltas (a B20 troca o estágio visível). Quem chega ao jogo já tem a relíquia do Limiar: estágio 1
  // até a B20 ligar a contagem de verdade.
  const coatRack = buildCoatRack(m);
  pose(coatRack.root, COAT_AT);
  toLot(coatRack.root);
  const vitrine = buildAntessalaVitrine(m);
  pose(vitrine.root, VITRINE_AT);
  toLot(vitrine.root);
  const seedling = buildSeedling(m, o.seedlingStage ?? seedlingStageFor(1));
  pose(seedling.root, SEEDLING_AT);
  toLot(seedling.root);
  const can = buildWateringCan(m);
  pose(can.root, CAN_AT);
  // solto (a B16 o pega: some da sala)
  can.root.userData.dynamic = true;
  toLot(can.root);
  await step();
  if (o.placeholders) buildPlaceholders(m, root, PLACEHOLDERS);
  // Alvos da mira (B16): o que vai para o lote perde as malhas, então cada objeto estático interativo ganha uma caixa de acerto
  // invisível (nenhuma chamada de desenho) do tamanho dele, medida ANTES de o lote esvaziar as peças.
  const hits = buildHitBoxes(m, root, { relogio: clock.root, quadro: corkboard.root, leitor: reader.root, placa: plaque.root, allstar: sneakers.root, muda: seedling.root, vitrine: vitrine.root, sofa: sofa.root, janela: win.root, shape: shape.root }, { casaco: { obj: coatRack.coat, size: [0.5, 0.75, 0.42], offset: [0, -0.4, 0] }, chapeu: { obj: coatRack.hat, size: [0.34, 0.18, 0.34], offset: [0, 0.04, 0] }, radio: { obj: radio.root, size: [0.12, 0.05, 0.08], offset: [0, 0.02, 0] }, regador: { obj: can.root, size: [0.13, 0.2, 0.26], offset: [0, 0.09, 0.03] } });
  // a relíquia no compartimento (escondida até a portinhola abrir) e a caixa de acerto dela, à frente da portinhola: a caixa
  // do relógio inteiro (alvo:relogio) fica atrás desta e a tamparia
  const relic = buildRelic(m);
  relic.root.position.set(RELIC_SEAT.x, RELIC_SEAT.y + RELIC.r + 0.003, RELIC_SEAT.z);
  relic.root.rotation.x = -0.28;
  relic.root.visible = false;
  clock.root.add(relic.root);
  const relicHit = new m.T.Mesh(m.own(new m.T.BoxGeometry(0.22, 0.325, 0.06)), m.own(new m.T.MeshBasicMaterial({ visible: false })));
  relicHit.position.set(0, 0.2375, 0.13);
  relicHit.name = "alvo:reliquia";
  relicHit.castShadow = false;
  relicHit.receiveShadow = false;
  clock.root.add(relicHit);
  const before = new Set<THREE.Object3D>();
  if (o.blockout) root.traverse((n) => before.add(n));
  // o brilho da mira (V0.3.4): cada caixa de acerto sabe a peça que representa; chamado ANTES de o lote esvaziar as peças
  const glowOnAim = prepareGlow(m, root, bake, { ...hits, reliquia: relicHit }, { relogio: clock.root, quadro: corkboard.root, leitor: reader.root, placa: plaque.root, allstar: sneakers.root, muda: seedling.root, vitrine: vitrine.root, sofa: sofa.root, janela: win.root, shape: shape.root, casaco: coatRack.coat, chapeu: coatRack.hat, radio: radio.root, regador: can.root, reliquia: relic.root }, {
    // o casaco e o chapéu não têm malha própria: são faixas do corpo do cabideiro
    casaco: { mesh: coatRack.body, range: coatRack.ranges.coat },
    chapeu: { mesh: coatRack.body, range: coatRack.ranges.hat },
  });
  batch.build(root);
  copaBatch.build(root);
  varandaBatch.build(root);
  glowOnAim();
  const lot = new Set<THREE.Object3D>();
  if (o.blockout) root.traverse((n) => !before.has(n) && lot.add(n));
  // o que ficou solto e um dia se mexe recebe a mesma luz fixa, assada onde está (sem luz real nova)
  const bakeOpts = { material: (mat: THREE.Material) => m.kit.baked(mat), bake };
  bakeAtRest(m.T, [...north.leaves, ceiling.oddity.tubes, drawer, padlock.root, typewriter.root, guestbook.root, mug.root, letter.root, phone.root, clock.pendulum, clock.door, basementDoor.root, radio.root, relic.root, shape.deck, seedling.plant, can.root], root, bakeOpts);
  bakeWheels(m, padlock, bakeOpts);
  bakeKeys(m, typewriter, root, bakeOpts);
  compactMaterialGroups(m.T, root);
  // o material que está de fato nos tubos (o gêmeo assado): é ele que a estranheza acende
  const tubeMesh = ceiling.oddity.tubes.children.find((c) => (c as THREE.Mesh).isMesh) as THREE.Mesh | undefined;
  const tube = (tubeMesh?.material ?? ceiling.oddity.tube) as THREE.MeshPhongMaterial;
  let blockout: AntessalaScene["blockout"];
  if (o.blockout) {
    const bo = await import("./blockout");
    // cada material real vira um gêmeo invisível (o código da camada ainda mexe nas cores e nos emissivos: o LED do leitor, a relíquia)
    const twins = new Map<THREE.Material, THREE.Material>();
    const hide = (mat: THREE.Material) => {
      let t = twins.get(mat);
      if (!t) {
        t = m.own(mat.clone());
        t.visible = false;
        twins.set(mat, t);
      }
      return t;
    };
    root.traverse((n) => {
      const mesh = n as THREE.Mesh;
      if (!mesh.isMesh || lot.has(mesh)) return;
      for (let p: THREE.Object3D | null = mesh; p; p = p.parent) if (p === pivot) return; // a lâmpada pendente segue à vista
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(hide) : hide(mesh.material);
    });
    const nodes = bo.buildBlockout(m, root, undefined, { stage: 1 });
    blockout = bo.mirrorBlockout(m, root, nodes, {
      visible: { cadeado: padlock.root, livro: guestbook.root, caneca: mug.root, carta: letter.root, maquina: typewriter.root, "base-celular": dock.root, reliquia: relic.root, radio: radio.root, relogio: clock.root },
      move: { gaveta: drawer },
      turn: { "relogio-pendulo": clock.pendulum, "relogio-portinhola": clock.door, "porta-norte-folha-o": north.leaves[0], "porta-norte-folha-l": north.leaves[1] },
      extra: { "celular-na-base": seat },
    });
  }
  return { blockout, lamp, lampPivot: pivot, mist: win.mist, northLeaves: north.leaves, oddity: { fixture: ceiling.oddity.fixture, tube }, light: o.light, props: { typewriter, guestbook, mug, letter, dock, phone }, walls: { clock, corkboard, plaque, reader, basementDoor }, living: { rug, sofa, sideTable, radio, heater, shape, sneakers }, fixtures: { coatRack, vitrine, seedling, can }, parts: { seat, drawer, padlock, hits: { ...hits, reliquia: relicHit }, winding, relic, lockPieces, lockShackle } };
}
