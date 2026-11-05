import type * as THREE from "three";
import type { Maker } from "../../../render/kit";
import { chamferBox } from "../../../render/shapes";
import { mergeGeometries, type MergePart } from "../../../render/slab";
import type { ShellMaterials } from "../shell";
import { drawSigilPanel } from "./basementDoor.textures";
import { BASEMENT_LEAF, BASEMENT_LEAF_AT, LEAF_PLAN } from "./walls";

/**
 * Folha da porta do Porão (B11), em código: madeira escura envernizada e craquelada (a mesma do batente que a casca já
 * tem), dentro do vão, com a face da frente 2 cm atrás do plano da parede, 2 mm de folga de cada lado e uma FRESTA PRETA de
 * 17 mm embaixo (dá no escuro do Porão). Porta de almofadas: uma lâmina de madeira de 3,8 cm (chanfrada, subdividida) e quatro
 * almofadas chanfradas erguidas 8 mm da face, em duas colunas (as de baixo altas, as de cima pequenas) entre montantes e
 * travessas (`leafLayout`); a almofada de cima do lado do puxador leva o sigilo do fantasma, riscado pequeno (textura própria). Ferragem de ferro grafite: três dobradiças de tira, a roseta com a alavanca virada para as
 * dobradiças e o escudo da fechadura (trancada: sem chave aqui).
 *
 * Três chamadas de desenho, TODAS soltas (a B18 e a B17 mexem na folha): a moldura com as almofadas (madeira da casca), o painel do
 * sigilo e a ferragem. Não abre nesta tarefa ("abrir o Porão" é de outra).
 *
 * Quadro local do `root`: origem no centro do pé da folha, +z para a sala (oeste), +x para o SUL (o lado do puxador). O `hinge` é a
 * dobradiça (borda norte, x = −w/2): girar o `hinge` em y abre a folha; `leaf` é a folha dentro dele.
 */

export type LeafRect = { id: string; kind: "montante" | "travessa" | "almofada"; x0: number; x1: number; y0: number; y1: number };

const STILE = LEAF_PLAN.stile;
const MULLION = LEAF_PLAN.mullion;
const RAIL = { bottom: LEAF_PLAN.railBottom, mid: LEAF_PLAN.railMid, top: LEAF_PLAN.railTop };

/** A planta da folha (x de −w/2 a w/2, y do pé ao topo). Montantes, travessas e almofadas LADRILHAM a folha, sem sobrepor; só as almofadas viram malha (a lâmina é uma só). */
export function leafLayout(): LeafRect[] {
  const { w, h } = BASEMENT_LEAF;
  const inner = w / 2 - STILE;
  const topY = h - RAIL.top;
  const rects: LeafRect[] = [
    { id: "montante-n", kind: "montante", x0: -w / 2, x1: -inner, y0: 0, y1: h },
    { id: "montante-s", kind: "montante", x0: inner, x1: w / 2, y0: 0, y1: h },
    { id: "travessa-baixo", kind: "travessa", x0: -inner, x1: inner, y0: 0, y1: RAIL.bottom },
    { id: "travessa-meio", kind: "travessa", x0: -inner, x1: inner, y0: RAIL.mid[0], y1: RAIL.mid[1] },
    { id: "travessa-topo", kind: "travessa", x0: -inner, x1: inner, y0: topY, y1: h },
    { id: "meio-baixo", kind: "montante", x0: -MULLION / 2, x1: MULLION / 2, y0: RAIL.bottom, y1: RAIL.mid[0] },
    { id: "meio-cima", kind: "montante", x0: -MULLION / 2, x1: MULLION / 2, y0: RAIL.mid[1], y1: topY },
  ];
  for (const [side, x0, x1] of [
    ["n", -inner, -MULLION / 2],
    ["s", MULLION / 2, inner],
  ] as const) {
    rects.push({ id: `almofada-baixo-${side}`, kind: "almofada", x0, x1, y0: RAIL.bottom, y1: RAIL.mid[0] });
    rects.push({ id: `almofada-cima-${side}`, kind: "almofada", x0, x1, y0: RAIL.mid[1], y1: topY });
  }
  return rects;
}

/** A almofada de cima do lado do puxador, a que leva o sigilo. */
export const SIGIL_PANEL_ID = "almofada-cima-s";

export type BasementDoorParts = {
  root: THREE.Group;
  hinge: THREE.Group;
  leaf: THREE.Group;
  frame: THREE.Mesh;
  sigilPanel: THREE.Mesh;
  hardware: THREE.Mesh;
};

export function buildBasementDoor(m: Maker, mats: ShellMaterials): BasementDoorParts {
  const { T, kit } = m;
  const { w, t } = BASEMENT_LEAF;
  const root = new T.Group();
  root.name = "porta-porao";
  root.position.set(BASEMENT_LEAF_AT.x, BASEMENT_LEAF_AT.y, BASEMENT_LEAF_AT.z);
  root.rotation.y = BASEMENT_LEAF_AT.ry;
  const hinge = new T.Group();
  hinge.name = "porta-porao-dobradica";
  hinge.position.set(-w / 2, 0, 0);
  root.add(hinge);
  const leaf = new T.Group();
  leaf.name = "porta-porao-folha";
  leaf.userData.dynamic = true;
  leaf.position.set(w / 2, 0, 0);
  hinge.add(leaf);

  const wood = { mode: "world", tile: [0.5, 1.2] } as const;
  const parts: MergePart[] = [];
  const hw: MergePart[] = [];
  const at = (x: number, y: number, z: number) => new T.Matrix4().makeTranslation(x, y, z);
  // a lâmina da folha (uma caixa chanfrada, subdividida a cada ~50 cm) e as almofadas erguidas dela
  const { h } = BASEMENT_LEAF;
  parts.push({ geo: chamferBox(T, w, h, t, { chamfer: 0.004, seg: 2, uv: wood }), matrix: at(0, h / 2, 0) });
  const { panelMargin: margin, panelRise: rise } = LEAF_PLAN;
  let sigilGeo: THREE.BufferGeometry | null = null;
  let sigilAt = { x: 0, y: 0, z: 0 };
  for (const r of leafLayout()) {
    if (r.kind !== "almofada") continue;
    const pw = r.x1 - r.x0 - 2 * margin;
    const ph = r.y1 - r.y0 - 2 * margin;
    // 14 mm de espessura: 6 mm presos dentro da lâmina, 8 mm para fora
    const depth = rise + 0.006;
    const cx = (r.x0 + r.x1) / 2;
    const cy = (r.y0 + r.y1) / 2;
    const cz = t / 2 + rise - depth / 2;
    const geo = chamferBox(T, pw, ph, depth, { chamfer: 0.003, seg: 1, uv: r.id === SIGIL_PANEL_ID ? { mode: "face" } : wood });
    if (r.id === SIGIL_PANEL_ID) {
      sigilGeo = geo;
      sigilAt = { x: cx, y: cy, z: cz };
    } else parts.push({ geo, matrix: at(cx, cy, cz) });
  }
  const frame = m.mesh(m.own(mergeGeometries(T, parts)), mats.darkWood, leaf, 0, 0, 0, { name: "porta-porao-moldura", cast: false });
  for (const p of parts) p.geo.dispose();

  const sigilMat = kit.phong({ map: m.tex("porao-sigilo", drawSigilPanel, 256), shininess: 34, specular: 0x1a120a });
  if (!sigilGeo) throw new Error("porta do Porão: sem a almofada do sigilo");
  const sigilPanel = m.mesh(m.own(sigilGeo), sigilMat, leaf, sigilAt.x, sigilAt.y, sigilAt.z, { name: "porta-porao-sigilo", cast: false });

  // ferragem de ferro: dobradiças de tira no lado norte, roseta com a alavanca virada para elas, escudo da fechadura
  const face = t / 2;
  for (const y of [0.34, 0.98, 1.62]) hw.push({ geo: chamferBox(T, 0.07, 0.1, 0.004, { chamfer: 0.001, seg: 1, uv: { mode: "face" } }), matrix: at(-w / 2 + 0.04, y, face + 0.002) });
  const rose = new T.LatheGeometry([[0.0001, 0], [0.026, 0], [0.026, 0.004], [0.014, 0.008], [0.0001, 0.009]].map(([r, y]) => new T.Vector2(r, y)), 6);
  rose.rotateX(Math.PI / 2);
  const handleX = w / 2 - STILE / 2;
  hw.push({ geo: rose, matrix: at(handleX, 0.97, face) });
  hw.push({ geo: chamferBox(T, 0.09, 0.016, 0.011, { chamfer: 0.002, seg: 1, uv: { mode: "face" } }), matrix: at(handleX - 0.04, 0.97, face + 0.0145) });
  hw.push({ geo: chamferBox(T, 0.028, 0.06, 0.003, { chamfer: 0.001, seg: 1, uv: { mode: "face" } }), matrix: at(handleX, 0.97 - 0.07, face + 0.0015) });
  const hardware = m.mesh(m.own(mergeGeometries(T, hw)), mats.iron, leaf, 0, 0, 0, { name: "porta-porao-ferragem", cast: false });
  for (const p of hw) p.geo.dispose();
  return { root, hinge, leaf, frame, sigilPanel, hardware };
}
