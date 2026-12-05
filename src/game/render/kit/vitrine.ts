import type { KitLit } from "../materials";
import type * as THREE from "three";
import { createAssembly, type Cell } from "../assemble";
import { chamferBox } from "../shapes";
import type { Maker } from "./maker";
import { kitGlass } from "./glass";
import { drawVitrineAtlas, VITRINE_CELLS, type VitrineVariant } from "./vitrineTextures";

/**
 * Vitrine reutilizável do kit (B13; a da Antessala é o 1º uso, a do Relicário da Fase 2 será o 2º): armário de caixa
 * com a parte de baixo fechada (duas portas de almofada), o vão envidraçado em cima com prateleiras, a cornija e as portas de
 * vidro com puxador. `buildVitrine(m, root, { w, h, d, shelves, doors, variant, seed })`.
 *
 * Duas malhas: `frame` (a caixa, as prateleiras e as ferragens: UM atlas, uma chamada) e `glass` (os painéis da frente, UM
 * material `kitGlass`, `renderOrder` 3, sem sombra, `userData.noPick`). O que fica DENTRO (frascos, o objeto exposto) é de quem
 * monta: se for transparente, `renderOrder` 2; o vidro desenha depois de tudo e nunca escreve profundidade, então não há
 * ordenação a errar. Quadro local: origem no centro da pegada, no chão; +y para cima; a FRENTE (os vidros) = +z; a largura
 * corre em x. Estático (a caixa vai para o lote).
 */
export type VitrineOptions = {
  w: number;
  h: number;
  d: number;
  /** Prateleiras no vão envidraçado (as de dentro; o fundo do vão é o tampo da parte de baixo). */
  shelves: number;
  /** Portas de vidro lado a lado. */
  doors: 1 | 2;
  /** Altura da parte de baixo, fechada (m). Padrão 0,62. */
  base?: number;
  variant?: VitrineVariant;
  seed?: number;
};

export type VitrineParts = {
  root: THREE.Group;
  frame: THREE.Mesh;
  glass: THREE.Mesh;
  /** O vão de dentro (m, quadro local): onde os frascos e o objeto exposto se apoiam. */
  interior: { x0: number; x1: number; z0: number; z1: number; y0: number; y1: number; /** topo de cada prateleira, do fundo do vão para cima (o 1º é o piso do vão) */ shelfTops: number[] };
  /** Tamanho de cada painel de vidro (m): o da frente, para o teste e a foto. */
  panes: { w: number; h: number; z: number; xs: number[] }[];
};

/** Espessuras da caixa (m). */
export const VITRINE_T = { side: 0.026, back: 0.014, shelf: 0.014, cornice: 0.05, plinth: 0.05, frame: 0.034, door: 0.022, gap: 0.004 } as const;

/** Material do caixilho por textura (a textura é do kit, então o material também): vitrines iguais se fundem no lote. */
const frameMaterials = new WeakMap<THREE.Texture, KitLit>();

export function buildVitrine(m: Maker, root: THREE.Object3D, o: VitrineOptions): VitrineParts {
  const { T, kit } = m;
  const { w, h, d, shelves, doors } = o;
  const base = o.base ?? 0.62;
  const variant = o.variant ?? "esmalte";
  const t = VITRINE_T;
  const group = new T.Group();
  group.name = "vitrine";
  root.add(group);
  const A = createAssembly(T);
  const cell = (c: keyof typeof VITRINE_CELLS): Cell => VITRINE_CELLS[c];
  const box = (bw: number, bh: number, bd: number, c: keyof typeof VITRINE_CELLS, x: number, y: number, z: number, chamfer = 0) =>
    A.add(chamferBox(T, bw, bh, bd, { chamfer, seg: 1, uv: { mode: "face" } }), cell(c), { x, y, z });

  const upperH = h - base - t.cornice;
  const innerW = w - 2 * t.side;
  // parte de baixo: o corpo fechado sobre o rodapé escuro, e as duas portas de almofada com os botões de latão
  box(w - 0.03, t.plinth, d - 0.03, "dark", 0, t.plinth / 2, 0);
  box(w, base - t.plinth, d, "paint", 0, t.plinth + (base - t.plinth) / 2, 0);
  const lowerH = base - t.plinth - 0.08;
  const panelW = (w - 0.1) / 2 - 0.01;
  for (const s of [-1, 1]) {
    box(panelW, lowerH, 0.014, "paint", s * (panelW / 2 + 0.01), t.plinth + 0.04 + lowerH / 2, d / 2 + 0.005);
    A.add(new T.CylinderGeometry(0.011, 0.011, 0.018, 6, 1, false), cell("brass"), { x: s * 0.03, y: base - 0.12, z: d / 2 + 0.021, rx: Math.PI / 2 });
  }
  // o vão: as duas laterais, o fundo, a cornija e as prateleiras
  const y0 = base;
  for (const s of [-1, 1]) box(t.side, upperH, d - t.back, "paint", s * (w / 2 - t.side / 2), y0 + upperH / 2, t.back / 2);
  box(innerW, upperH, t.back, "back", 0, y0 + upperH / 2, -d / 2 + t.back / 2);
  box(w + 0.03, t.cornice, d + 0.02, "paint", 0, h - t.cornice / 2, 0.01, 0.008);
  const shelfTops: number[] = [y0];
  for (let i = 0; i < shelves; i++) {
    const y = y0 + (upperH * (i + 1)) / (shelves + 1);
    box(innerW, t.shelf, d - t.back - 0.03, "paint", 0, y, t.back / 2 - 0.012);
    shelfTops.push(y + t.shelf / 2);
  }
  // portas de vidro: dois montantes, duas travessas e, se a porta é larga, a travessa do meio; puxador de latão na emenda
  const front = d / 2 - t.door / 2 - 0.004;
  const dw = (innerW + 0.01) / doors - t.gap;
  const dh = upperH - 0.01;
  const dy = y0 + dh / 2 + 0.003;
  const xs: number[] = [];
  for (let i = 0; i < doors; i++) {
    const cx = -innerW / 2 + (innerW * (2 * i + 1)) / (2 * doors);
    xs.push(cx);
    for (const s of [-1, 1]) box(t.frame, dh, t.door, "paint", cx + s * (dw / 2 - t.frame / 2), dy, front);
    for (const s of [-1, 1]) box(dw - 2 * t.frame, t.frame, t.door, "paint", cx, dy + s * (dh / 2 - t.frame / 2), front);
    if (dw > 0.3) box(dw - 2 * t.frame, 0.02, t.door, "paint", cx, dy + dh * 0.12, front);
    const handleSide = doors === 2 ? (i === 0 ? 1 : -1) : 1;
    box(0.014, 0.09, 0.018, "brass", cx + handleSide * (dw / 2 - 0.02), dy - dh * 0.1, front + t.door / 2 + 0.006, 0.002);
  }
  // a semente entra na chave: vitrines com sementes diferentes têm desgaste diferente; as iguais dividem textura e material
  const seed = o.seed ?? 5301;
  const map = m.tex(`vitrine-${variant}-${seed}`, drawVitrineAtlas(variant, seed), 128);
  let mat = frameMaterials.get(map);
  if (!mat) {
    mat = kit.phong({ map, shininess: variant === "madeira" ? 34 : 22, specular: 0x24201a });
    frameMaterials.set(map, mat);
  }
  const frame = m.mesh(m.own(A.build()), mat, group, 0, 0, 0, { name: "vitrine-caixa" });

  // vidros: um painel por porta, um pouco atrás do caixilho (1 mm atrás da face de trás dele, sem plano coincidente)
  const paneW = dw - 2 * t.frame + 0.01;
  const paneH = dh - 2 * t.frame + 0.01;
  // escuro: o vidro é sem luz, então um tom claro brilharia mais que a sala e esconderia o que há dentro
  const glassMat = kitGlass(kit, { tint: 0x46524c, opacity: 0.85, band: 0.9, dirt: 0.75 });
  const glassGeos: THREE.BufferGeometry[] = [];
  const merged = new T.BufferGeometry();
  const pos: number[] = [];
  const uvs: number[] = [];
  const nor: number[] = [];
  const idx: number[] = [];
  const gz = front - t.door / 2 + 0.004;
  xs.forEach((cx, i) => {
    const g = new T.PlaneGeometry(paneW, paneH, 2, 4);
    g.translate(cx, dy, gz);
    const p = g.getAttribute("position");
    const n = g.getAttribute("normal");
    const u = g.getAttribute("uv");
    const base0 = pos.length / 3;
    for (let k = 0; k < p.count; k++) {
      pos.push(p.getX(k), p.getY(k), p.getZ(k));
      nor.push(n.getX(k), n.getY(k), n.getZ(k));
      // cada porta mostra um pedaço diferente da textura (o reflexo não repete igual nas duas)
      uvs.push(u.getX(k) * 0.5 + (i % 2) * 0.5, u.getY(k));
    }
    const ix = g.getIndex()!;
    for (let k = 0; k < ix.count; k++) idx.push(base0 + ix.getX(k));
    glassGeos.push(g);
  });
  for (const g of glassGeos) g.dispose();
  merged.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  merged.setAttribute("normal", new T.Float32BufferAttribute(nor, 3));
  merged.setAttribute("uv", new T.Float32BufferAttribute(uvs, 2));
  merged.setIndex(idx);
  const glass = m.mesh(merged, glassMat, group, 0, 0, 0, { name: "vitrine-vidro", cast: false, recv: false });
  glass.renderOrder = 3;
  glass.userData.noPick = true;

  return {
    root: group,
    frame,
    glass,
    interior: { x0: -innerW / 2, x1: innerW / 2, z0: -d / 2 + t.back, z1: front - t.door / 2, y0, y1: y0 + upperH, shelfTops },
    panes: [{ w: paneW, h: paneH, z: gz, xs }],
  };
}
