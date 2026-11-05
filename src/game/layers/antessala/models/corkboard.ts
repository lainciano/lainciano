import type * as THREE from "three";
import type { Maker } from "../../../render/kit";
import { chamferBox } from "../../../render/shapes";
import { atlasCell, createAssembly, type Cell } from "./assemble";
import { CORK_ATLAS, CORK_CELL, drawCorkAtlas, drawCorkFace } from "./corkboard.textures";
import { CORK_INNER, CORKBOARD, CORKBOARD_PINS, CORKBOARD_THREAD } from "./walls";

/**
 * Quadro de cortiça com barbante vermelho (B11), em código: uma moldura de carvalho de 80 × 60 cm (quatro réguas
 * chanfradas, 3,2 cm de fundo), a cortiça 1,6 cm para dentro (uma folha subdividida com a textura das fotos e dos
 * recortes já pregados, ver `corkboard.textures.ts`), os alfinetes em 3D (cones baixos de latão e osso) e o barbante
 * vermelho esticado entre eles, a única cor viva do quadro. Os lugares dos documentos achados (B20) estão em
 * `CORKBOARD_SLOTS`, com o alfinete e o barbante já passando por eles.
 *
 * Duas chamadas de desenho: a moldura com os alfinetes e o barbante (um atlas de 4 células) e a cortiça (textura própria).
 * Estático: vai inteiro para o lote da cena.
 *
 * Quadro local: origem no CENTRO do quadro, o fundo em z = 0, +z para a sala, +x à direita, +y para cima.
 */

export type CorkboardParts = { root: THREE.Group; frame: THREE.Mesh; cork: THREE.Mesh };

export function buildCorkboard(m: Maker): CorkboardParts {
  const { T, kit } = m;
  const root = new T.Group();
  root.name = "quadro";
  const cell = (i: number): Cell => atlasCell(CORK_ATLAS.cols, CORK_ATLAS.rows, i, 0.006);
  const A = createAssembly(T);
  const { w, h, bar, depth, corkZ } = CORKBOARD;

  // moldura: réguas de cima e de baixo inteiras, as laterais entre elas
  const rail = (rw: number, rh: number, x: number, y: number) => A.add(chamferBox(T, rw, rh, depth, { chamfer: 0.003, seg: 1, uv: { mode: "face" } }), cell(CORK_CELL.oak), { x, y, z: depth / 2 });
  for (const s of [-1, 1]) rail(w, bar, 0, s * (h / 2 - bar / 2));
  for (const s of [-1, 1]) rail(bar, h - 2 * bar, s * (w / 2 - bar / 2), 0);

  // alfinetes: cone baixo de 6 faces, ponta para a sala
  const PIN_Z = corkZ;
  for (const p of CORKBOARD_PINS) {
    const cone = new T.ConeGeometry(0.0078, 0.0055, 6, 1, true);
    cone.rotateX(Math.PI / 2);
    A.add(cone, cell(p.color === "ocre" ? CORK_CELL.ocher : CORK_CELL.bone), { x: p.x, y: p.y, z: PIN_Z + 0.00275 });
  }
  // barbante: um prisma de 4 faces (4,6 mm de diâmetro: o barbante grosso do dono, que se lê a um metro) entre cada par de alfinetes seguidos, 3,5 mm acima da cortiça
  const at = (id: string) => CORKBOARD_PINS.find((p) => p.id === id)!;
  for (let i = 0; i + 1 < CORKBOARD_THREAD.length; i++) {
    const a = at(CORKBOARD_THREAD[i]);
    const b = at(CORKBOARD_THREAD[i + 1]);
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const seg = new T.CylinderGeometry(0.0023, 0.0023, len, 4, 1, true);
    A.add(seg, cell(CORK_CELL.thread), { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: PIN_Z + 0.0035, rz: Math.atan2(-(b.x - a.x), b.y - a.y) });
  }
  const frameMat = kit.phong({ map: m.tex("quadro", drawCorkAtlas, 128), shininess: 14, specular: 0x14100a });
  const frame = m.mesh(m.own(A.build()), frameMat, root, 0, 0, 0, { name: "quadro-moldura", cast: false });

  // cortiça: uma folha subdividida (grade de ~20 cm) com a textura dos recortes
  const corkMat = kit.phong({ map: m.tex("quadro-cortica", drawCorkFace, 256), shininess: 3, specular: 0x050403 });
  const cork = m.mesh(new T.PlaneGeometry(CORK_INNER.w, CORK_INNER.h, 4, 3), corkMat, root, 0, 0, corkZ, { name: "quadro-cortica", cast: false });
  return { root, frame, cork };
}
