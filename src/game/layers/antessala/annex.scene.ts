import type * as THREE from "three";
import { buildCeiling, buildFloor, buildSkirting, buildWalls, type Maker, type RoomSpec } from "../../render/kit";
import { drawWood } from "../cinza/textures";
import { mulberry, type Draw } from "../../render/paint";
import { COPA, COPA_WINDOW, PORCH_POSTS, PORCH_STEPS, VARANDA } from "./annex";
import { SOUTH_DOOR, WALL_BAND } from "./places";
import type { ShellMaterials } from "./shell";
import * as tx from "./textures";

/**
 * Casca da copa e da varanda (T2). A copa usa o mesmo acabamento da portaria (a barra de tinta a óleo, o granilite, o
 * forro), montada pelo kit de sala no próprio referencial e deslocada para leste. A varanda é aberta: assoalho de
 * tábuas, forro de madeira, a fachada caiada com o vão da porta, quatro colunas, guarda-corpo com balaústres e três
 * degraus para o jardim; lá fora o chão escuro. Tudo estático (vai para o lote); os objetos de cada canto são do T3.
 */

const CW = COPA.maxX - COPA.minX;
const CD = COPA.maxZ - COPA.minZ;
const CX = (COPA.minX + COPA.maxX) / 2;
const CZ = (COPA.minZ + COPA.maxZ) / 2;

export const COPA_ROOM: RoomSpec = {
  width: CW,
  depth: CD,
  height: COPA.h,
  step: 0.2,
  band: WALL_BAND,
  seed: 4300,
  openings: [
    // a porta para a portaria (o vão que era do Porão), no meio da parede oeste
    { wall: "o", center: 0.9 - CZ, width: 0.8, height: 2.0 },
    { wall: "l", center: (COPA_WINDOW.z0 + COPA_WINDOW.z1) / 2 - CZ, width: COPA_WINDOW.z1 - COPA_WINDOW.z0, height: COPA_WINDOW.top - COPA_WINDOW.sill, sill: COPA_WINDOW.sill },
  ],
  skin: {
    walls: {
      n: { key: "copa-parede-n", draw: tx.drawWall(4301, CW, [], 6) },
      s: { key: "copa-parede-s", draw: tx.drawWall(4302, CW, [], 6) },
      o: { key: "copa-parede-o", draw: tx.drawWall(4303, CD, [], 4) },
      l: { key: "copa-parede-l", draw: tx.drawWall(4304, CD, [], 8) },
    },
    ceiling: tx.drawCeiling([]),
  },
};

/** Muro de tijolo aparente (a vista da copa): fiadas desencontradas, argamassa clara, tijolos de tons diferentes. */
function drawBrick(seed: number): Draw {
  return (g, w, h) => {
    const r = mulberry(seed);
    g.fillStyle = "#8d8276";
    g.fillRect(0, 0, w, h);
    const rows = 16;
    const bh = h / rows;
    const bw = w / 4;
    for (let row = 0; row < rows; row++) {
      const off = row % 2 ? bw / 2 : 0;
      for (let col = -1; col < 5; col++) {
        const tone = 70 + Math.floor(r() * 40);
        g.fillStyle = `rgb(${tone + 40},${tone - 10},${tone - 30})`;
        g.fillRect(col * bw + off + 1.5, row * bh + 1.5, bw - 3, bh - 3);
      }
    }
  };
}

/** As peças estáticas de cada sala vão para o lote DA SALA: o corte por campo de visão do three vale por sala. */
/** Céu de noite de lua: azul fundo no horizonte que escurece para cima, estrelas miúdas, a lua baixa a sudeste. */
const drawNightSky: Draw = (g, w, h) => {
  const r = mulberry(4406);
  const grd = g.createLinearGradient(0, 0, 0, h);
  grd.addColorStop(0, "#010205");
  grd.addColorStop(0.75, "#0b1424");
  grd.addColorStop(1, "#1b2942");
  g.fillStyle = grd;
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 420; i++) {
    const y = r() * h * 0.8;
    g.fillStyle = `rgba(220,225,255,${0.15 + r() * 0.45})`;
    g.fillRect(r() * w, y, 0.5, 0.5);
  }
  const mx = w * 0.62;
  const my = h * 0.55;
  const halo = g.createRadialGradient(mx, my, 0, mx, my, w * 0.08);
  halo.addColorStop(0, "rgba(230,235,255,1)");
  halo.addColorStop(0.08, "rgba(220,228,255,0.9)");
  halo.addColorStop(0.2, "rgba(120,140,190,0.25)");
  halo.addColorStop(1, "rgba(40,60,100,0)");
  g.fillStyle = halo;
  g.fillRect(0, 0, w, h);
};

export type AnnexParts = { copa: THREE.Group; varanda: THREE.Group; copaStatics: THREE.Object3D[]; varandaStatics: THREE.Object3D[] };

export function buildAnnex(m: Maker, root: THREE.Group, mats: ShellMaterials): AnnexParts {
  const { T, kit } = m;
  let statics: THREE.Object3D[] = [];
  const copaStatics = statics;

  // --- copa
  const copa = new T.Group();
  copa.name = "copa";
  copa.position.set(CX, 0, CZ);
  root.add(copa);
  const floor = buildFloor(m, copa, COPA_ROOM);
  statics.push(floor.mesh, ...buildWalls(m, copa, COPA_ROOM), buildCeiling(m, copa, COPA_ROOM), ...buildSkirting(m, copa, COPA_ROOM));
  // vão da janela alta: reboco nos lados e na verga; lá fora o muro de tijolo a um metro
  const wz = (COPA_WINDOW.z0 + COPA_WINDOW.z1) / 2 - CZ;
  const wh = (COPA_WINDOW.z1 - COPA_WINDOW.z0) / 2;
  const wy = (COPA_WINDOW.sill + COPA_WINDOW.top) / 2;
  const WH = COPA_WINDOW.top - COPA_WINDOW.sill;
  for (const s of [-1, 1]) statics.push(m.box(0.2, WH, 0.03, mats.plaster, copa, CW / 2 + 0.1, wy, wz + s * (wh - 0.015), { cast: false }));
  statics.push(m.box(0.2, 0.03, 2 * wh, mats.plaster, copa, CW / 2 + 0.1, COPA_WINDOW.top - 0.015, wz, { cast: false }));
  statics.push(m.box(0.26, 0.04, 2 * wh + 0.08, mats.stone, copa, CW / 2 + 0.07, COPA_WINDOW.sill - 0.02, wz, { chamfer: 0.004 }));
  // alisares do vão da porta do lado da copa (o batente e o lado da portaria são do `buildBasementOpening`)
  {
    const dz = 0.9 - CZ;
    const hw = 0.4;
    const top = 2.0;
    const TR = 0.07;
    const TT = 0.016;
    const JW = 0.04;
    const x = -CW / 2 + TT / 2;
    const wood = { mode: "world" as const, tile: [0.5, 1.2] as [number, number] };
    for (const s of [-1, 1]) statics.push(m.box(TT, top + TR - JW, TR, mats.darkWood, copa, x, (top + TR - JW) / 2, dz + s * (hw - JW + TR / 2), { chamfer: 0.004, uv: wood, seg: 3 }));
    statics.push(m.box(TT, TR, 2 * (hw - JW + TR), mats.darkWood, copa, x, top - JW + TR / 2, dz, { chamfer: 0.004, uv: wood }));
  }
  const brick = kit.phong({ map: m.tex("muro-tijolo", drawBrick(4310), 256), shininess: 4, specular: 0x000000 });
  statics.push(m.box(0.25, 3.2, 4, brick, copa, CW / 2 + 1.3, 1.6, wz, { cast: false }));

  // --- varanda
  statics = [];
  const varandaStatics = statics;
  const varanda = new T.Group();
  varanda.name = "varanda";
  root.add(varanda);
  const VW = VARANDA.maxX - VARANDA.minX;
  const VD = VARANDA.maxZ - VARANDA.minZ;
  const vz = (VARANDA.minZ + VARANDA.maxZ) / 2;
  const boards = kit.phong({ map: m.tex("varanda-tabuas", drawWood(4401, "#5a3a22", false), 256), shininess: 8, specular: 0x060606 });
  const forro = kit.phong({ map: m.tex("varanda-forro", drawWood(4402, "#7a5434", false), 256), shininess: 4, specular: 0x000000 });
  const lime = kit.phong({ map: m.tex("fachada-cal", tx.drawWall(4403, VW, [], 10), 256), shininess: 4, specular: 0x000000 });
  const rnd = mulberry(4404);
  // assoalho: tábuas de 11,5 cm correndo de leste a oeste, cada uma um pouco diferente
  const PLANK = 0.115;
  const n = Math.floor(VD / PLANK);
  for (let i = 0; i < n; i++) {
    const z = VARANDA.minZ + PLANK * (i + 0.5);
    statics.push(m.box(VW, 0.03 + rnd() * 0.004, PLANK - 0.004, boards, varanda, 0, -0.015, z, { chamfer: 0.003, cast: false }));
  }
  // forro
  statics.push(m.box(VW + 0.3, 0.02, VD + 0.2, forro, varanda, 0, VARANDA.h, vz, { cast: false }));
  // fachada caiada, com o vão da porta (por fora da parede sul da portaria)
  const fz = VARANDA.minZ - 0.025;
  const leftW = SOUTH_DOOR.x0 - VARANDA.minX;
  const rightW = VARANDA.maxX - SOUTH_DOOR.x1;
  statics.push(m.box(leftW, VARANDA.h, 0.05, lime, varanda, VARANDA.minX + leftW / 2, VARANDA.h / 2, fz, { cast: false }));
  statics.push(m.box(rightW, VARANDA.h, 0.05, lime, varanda, SOUTH_DOOR.x1 + rightW / 2, VARANDA.h / 2, fz, { cast: false }));
  statics.push(m.box(SOUTH_DOOR.x1 - SOUTH_DOOR.x0, VARANDA.h - SOUTH_DOOR.top, 0.05, lime, varanda, (SOUTH_DOOR.x0 + SOUTH_DOOR.x1) / 2, (VARANDA.h + SOUTH_DOOR.top) / 2, fz, { cast: false }));
  // colunas
  for (const p of PORCH_POSTS) statics.push(m.box(0.14, VARANDA.h, 0.14, mats.darkWood, varanda, p.x, VARANDA.h / 2, p.z, { chamfer: 0.01 }));
  // guarda-corpo: corrimão, travessa de baixo e balaústres, nos lados e na frente (menos nos degraus)
  const rail = (x0: number, x1: number, z0: number, z1: number) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const along = Math.abs(x1 - x0) > Math.abs(z1 - z0);
    const mx = (x0 + x1) / 2;
    const mz = (z0 + z1) / 2;
    for (const y of [0.92, 0.12]) statics.push(m.box(along ? len : 0.06, 0.05, along ? 0.06 : len, mats.darkWood, varanda, mx, y, mz, { chamfer: 0.006 }));
    const count = Math.floor(len / 0.14);
    for (let k = 1; k < count; k++) {
      const t = k / count;
      statics.push(m.box(0.035, 0.75, 0.035, mats.darkWood, varanda, x0 + (x1 - x0) * t, 0.52, z0 + (z1 - z0) * t, { chamfer: 0.004 }));
    }
  };
  const front = VARANDA.maxZ - 0.12;
  rail(VARANDA.minX + 0.12, PORCH_STEPS.x0 - 0.1, front, front);
  rail(PORCH_STEPS.x1 + 0.1, VARANDA.maxX - 0.12, front, front);
  rail(VARANDA.minX + 0.12, VARANDA.minX + 0.12, VARANDA.minZ + 0.1, front);
  rail(VARANDA.maxX - 0.12, VARANDA.maxX - 0.12, VARANDA.minZ + 0.1, front);
  // degraus para o jardim
  for (let s = 0; s < 3; s++) statics.push(m.box(PORCH_STEPS.x1 - PORCH_STEPS.x0 + 0.2, 0.17, 0.3, mats.stone, varanda, 0, -0.085 - s * 0.17, VARANDA.maxZ + 0.15 + s * 0.3, { chamfer: 0.006 }));
  // lá fora: o chão do jardim no escuro
  const ground = kit.phong({ color: 0x0e110c, shininess: 2, specular: 0x000000 });
  statics.push(m.mesh(new T.PlaneGeometry(40, 30, 20, 15).rotateX(-Math.PI / 2), ground, varanda, 0, -0.51, VARANDA.maxZ + 15, { cast: false }));

  // céu de noite e o vale: uma cúpula pintada (sem luz própria; o luar que ilumina é o portal assado) e a silhueta dos
  // morros do outro lado do vale, com a luz pequena de uma casa que ainda não saiu
  // a cor escurece o céu pintado (o emissivo da alta fidelidade é a cor vezes a textura)
  const sky = kit.basic({ map: m.tex("ceu-noite", drawNightSky, 256), color: 0x2a2a2a, side: T.BackSide, fog: false });
  const dome = m.mesh(new T.SphereGeometry(60, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2 + 0.15), sky, varanda, 0, -3, VARANDA.maxZ, { cast: false, recv: false });
  dome.name = "ceu";
  const hillsMat = kit.basic({ color: 0x05070a, fog: false });
  const hills = new T.Shape();
  hills.moveTo(-70, -6);
  const hr = mulberry(4405);
  // o outro lado do vale: longe e largo, a linha dos morros baixa e cheia de ondas pequenas
  for (let x = -240; x <= 240; x += 3) hills.lineTo(x, 9 + Math.sin(x * 0.021) * 6 + Math.sin(x * 0.067 + 1) * 2.2 + Math.sin(x * 0.19 + 2) * 0.7 + hr() * 0.4);
  hills.lineTo(240, -6);
  m.mesh(new T.ShapeGeometry(hills), hillsMat, varanda, 0, -10, VARANDA.maxZ + 160, { ry: Math.PI, cast: false, recv: false }).name = "morros";
  m.mesh(new T.SphereGeometry(0.35, 6, 4), kit.basic({ color: 0xffc070, fog: false }), varanda, 38, 4.2, VARANDA.maxZ + 158, { cast: false, recv: false }).name = "casa-longe";

  return { copa, varanda, copaStatics, varandaStatics };
}
