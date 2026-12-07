import type * as THREE from "three";
import type { HdKit, PbrOptions } from "../../../render/hdKit";
import type { Maker, MeshOpts } from "../../../render/kit";
import { brass, enamel, formica, wood, type PbrCanvases } from "../../../render/pbr/library";
import type { Draw } from "../../../render/paint";
import { roundedBox, type RoundedBoxOptions } from "../../../render/rounded";
import { applianceEnamel, brushedSteel, clayPbr, clothPbr, paintedWood, tiles, vinyl } from "./copa.textures";

/**
 * Ferramentas e materiais das peças da copa (F3), na receita da prova B (`antessala-hd/scene.js`): caixa de cantos
 * redondos (`rbox`), torneado de 48–72 gomos (`lathe`), tubo por curva (`tube`) para alças, bicos e ferragem, e a
 * "casca" de pano (`sheet`: duas folhas a 2 mm, para o pano ter espessura). Cada peça nasce com a base em y = 0 e a
 * frente para +z; quem monta a copa gira e põe no lugar.
 */

export type V2 = readonly [number, number];
export type V3 = readonly [number, number, number];
export type BoxO = MeshOpts & Partial<Pick<RoundedBoxOptions, "maxCell" | "open" | "soft" | "puff" | "uv">>;

export type CopaTools = {
  m: Maker;
  T: typeof THREE;
  kit: HdKit;
  mats: CopaMats;
  group(parent: THREE.Object3D, x?: number, y?: number, z?: number, ry?: number, name?: string): THREE.Group;
  rbox(w: number, h: number, d: number, r: number, mat: THREE.Material, parent: THREE.Object3D, x: number, y: number, z: number, o?: BoxO): THREE.Mesh;
  /** Torneado: perfil `[raio, altura]` de baixo para cima (feche a boca com raio 0 para um sólido). */
  lathe(pts: readonly V2[], segs: number, mat: THREE.Material, parent: THREE.Object3D, x: number, y: number, z: number, o?: MeshOpts & { phiLength?: number }): THREE.Mesh;
  /** Tubo pela curva Catmull-Rom dos pontos (alças, bicos, mangueira, arame). */
  tube(pts: readonly V3[], radius: number, mat: THREE.Material, parent: THREE.Object3D, o?: MeshOpts & { seg?: number; radial?: number; closed?: boolean }): THREE.Mesh;
  cyl(rTop: number, rBot: number, h: number, segs: number, mat: THREE.Material, parent: THREE.Object3D, x: number, y: number, z: number, o?: MeshOpts): THREE.Mesh;
  /**
   * Pano com espessura: a superfície `at(u, v)` (u, v em 0..1) vira duas folhas a `t` uma da outra (a de trás com a
   * ordem invertida), mais a costura das bordas; a malha passa na auditoria de espessura.
   */
  sheet(at: (u: number, v: number) => V3, nu: number, nv: number, t: number, mat: THREE.Material, parent: THREE.Object3D, o?: MeshOpts): THREE.Mesh;
};

export type CopaMats = ReturnType<typeof createCopaMats>;

/** Os materiais da copa. Sem `pbr` (o teste de unidade troca o kit), cai numa superfície lisa da mesma cor. */
export function createCopaMats(kit: HdKit) {
  const pbr = (key: string, build: () => PbrCanvases, o: PbrOptions = {}) =>
    typeof kit.pbr === "function" ? kit.pbr(key, build, o) : kit.surface(`hotel:copa:${key}`, { color: o.color ?? 0xcccccc, roughness: o.roughness ?? 0.6, metalness: o.metalness ?? 0 });
  const S = (key: string, color: number, roughness: number, metalness = 0, extra: Record<string, unknown> = {}) => kit.surface(`hotel:copa:${key}`, { color, roughness, metalness, ...extra });
  return {
    formica: pbr("formica", formica, { normalScale: 0.6 }),
    formicaTable: pbr("formica", formica, { color: 0xc9d4c8, normalScale: 0.6 }),
    cabinet: pbr("copa-madeira-pintada", () => paintedWood(611), { normalScale: 0.8 }),
    cabinetInside: S("armario-dentro", 0x4a3c2c, 0.85),
    woodRaw: pbr("madeira", () => wood(203, "#5a3a22"), { normalScale: 0.7 }),
    woodHandle: pbr("madeira-cabo", () => wood(217, "#3a2416"), { normalScale: 0.5 }),
    enamelMug: pbr("esmalte", enamel, { normalScale: 0.5 }),
    /** O bule: o esmalte repetido na volta e com relevo baixo (esticado no bojo inteiro virava vinco). */
    enamelPot: pbr("esmalte", enamel, { normalScale: 0.18, repeat: [2, 1] }),
    towel: pbr("copa-pano-prato", () => clothPbr(977), { normalScale: 0.9 }),
    appliance: pbr("copa-esmalte-branco", () => applianceEnamel(733), { normalScale: 0.5 }),
    applianceFridge: pbr("copa-esmalte-geladeira", () => applianceEnamel(741, "#ddd8c8"), { normalScale: 0.5 }),
    gasPaint: pbr("copa-esmalte-botijao", () => applianceEnamel(759, "#4e6f63"), { normalScale: 0.7, roughness: 1 }),
    brass: pbr("latao", brass, { metalness: 1 }),
    // metal fosco que recebe a luz assada (o ambiente da camada é capturado na portaria, âmbar: metal puro lia como madeira)
    steel: pbr("copa-inox", () => brushedSteel(811), { metalness: 0.38, color: 0xc4c8ca, normalScale: 0.4 }),
    tiles: pbr("copa-azulejo", () => tiles(907, 2.4, 0.62), { normalScale: 0.7 }),
    vinyl: pbr("copa-napa", () => vinyl(941), { normalScale: 0.6 }),
    vinylWhole: pbr("copa-napa-inteira", () => vinyl(947, "#6e1c18", false), { normalScale: 0.6 }),
    chrome: S("cromo", 0xd2d2d0, 0.18, 1),
    iron: S("ferro", 0x1b1b1c, 0.55, 0.7),
    cast: S("ferro-fundido", 0x121212, 0.75, 0.6),
    alu: S("aluminio", 0xb3b3ae, 0.34, 0.9),
    bakelite: S("baquelite", 0x0d0c0b, 0.35),
    rubber: S("borracha", 0x16161a, 0.8),
    clay: pbr("copa-barro", () => clayPbr(953), { normalScale: 0.8 }),
    plasticRed: S("plastico-vermelho", 0x9a1d18, 0.45),
    plasticYellow: S("plastico-amarelo", 0xd8a41a, 0.4),
    plasticGreen: S("plastico-verde", 0x6e8264, 0.55),
    glass: S("vidro", 0xb8c8c0, 0.06, 0, { transparent: true, opacity: 0.28 }),
    water: S("agua", 0x8a9a98, 0.04, 0, { transparent: true, opacity: 0.45 }),
    coffee: S("cafe", 0x140a04, 0.08),
    grounds: S("po-cafe", 0x2a1608, 0.95),
    paper: S("papel", 0xd8d0bc, 0.92),
    newsprint: S("jornal", 0xbdb6a2, 0.95),
    soap: S("sabao", 0xc8b46a, 0.6),
    sponge: S("bucha", 0xc9b048, 0.95),
    crochet: S("croche", 0xe8e0cc, 0.98),
    rag: S("pano-chao", 0x8a8070, 0.98),
    flame: S("chama", 0x000000, 1, 0, { emissive: 0x3a6cff, emissiveIntensity: 3, transparent: true, opacity: 0.8, lit: false }),
    bulb: S("lampada", 0x000000, 1, 0, { emissive: 0xffd9a0, emissiveIntensity: 2.4, lit: false }),
    /** Desenho de cor por cima de uma superfície (rótulos, pano, papel). */
    painted(key: string, draw: Draw, size: 256 | 512 | 1024, p: { roughness: number; metalness?: number; side?: THREE.Side; color?: number }) {
      const mat = kit.surface(`hotel:copa:${key}`, { color: p.color ?? 0xffffff, roughness: p.roughness, metalness: p.metalness ?? 0, side: p.side });
      if (!mat.map) mat.map = kit.paint(`hotel:copa:${key}`, draw, size, "color");
      return mat;
    },
  };
}

export function createCopaTools(m: Maker, kit: HdKit): CopaTools {
  const { T } = m;
  const mats = createCopaMats(kit);
  const group: CopaTools["group"] = (parent, x = 0, y = 0, z = 0, ry = 0, name) => {
    const g = new T.Group();
    g.position.set(x, y, z);
    g.rotation.y = ry;
    if (name) g.name = name;
    parent.add(g);
    return g;
  };
  return {
    m,
    T,
    kit,
    mats,
    group,
    rbox: (w, h, d, r, mat, parent, x, y, z, o = {}) => m.mesh(roundedBox(T, { w, h, d, r, maxCell: o.maxCell, open: o.open, soft: o.soft, puff: o.puff, uv: o.uv }), mat, parent, x, y, z, o),
    lathe: (pts, segs, mat, parent, x, y, z, o = {}) => m.mesh(unitNormals(new T.LatheGeometry(pts.map(([a, b]) => new T.Vector2(a, b)), segs, 0, o.phiLength ?? Math.PI * 2)), mat, parent, x, y, z, o),
    tube: (pts, radius, mat, parent, o = {}) => {
      const curve = new T.CatmullRomCurve3(pts.map((p) => new T.Vector3(p[0], p[1], p[2])), o.closed ?? false);
      return m.mesh(new T.TubeGeometry(curve, o.seg ?? 24, radius, o.radial ?? 10, o.closed ?? false), mat, parent, 0, 0, 0, o);
    },
    cyl: (rTop, rBot, h, segs, mat, parent, x, y, z, o = {}) => m.mesh(new T.CylinderGeometry(rTop, rBot, h, segs), mat, parent, x, y, z, o),
    sheet(at, nu, nv, t, mat, parent, o = {}) {
      const pos: number[] = [];
      const uv: number[] = [];
      const idx: number[] = [];
      const cols = nu + 1;
      const rows = nv + 1;
      // folha da frente e a normal aproximada (diferenças finitas) para afastar a de trás
      const front: [number, number, number][] = [];
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) front.push([...at(i / nu, j / nv)] as [number, number, number]);
      const normalAt = (i: number, j: number) => {
        const p = (a: number, b: number) => front[Math.min(rows - 1, Math.max(0, b)) * cols + Math.min(cols - 1, Math.max(0, a))];
        const du = p(i + 1, j).map((v, k) => v - p(i - 1, j)[k]);
        const dv = p(i, j + 1).map((v, k) => v - p(i, j - 1)[k]);
        const n = [du[1] * dv[2] - du[2] * dv[1], du[2] * dv[0] - du[0] * dv[2], du[0] * dv[1] - du[1] * dv[0]];
        const l = Math.hypot(n[0], n[1], n[2]) || 1;
        return n.map((v) => v / l);
      };
      for (let layer = 0; layer < 2; layer++)
        for (let j = 0; j < rows; j++)
          for (let i = 0; i < cols; i++) {
            const p = front[j * cols + i];
            const n = layer ? normalAt(i, j) : [0, 0, 0];
            pos.push(p[0] - n[0] * t, p[1] - n[1] * t, p[2] - n[2] * t);
            uv.push(i / nu, j / nv);
          }
      const back = rows * cols;
      for (let j = 0; j < nv; j++)
        for (let i = 0; i < nu; i++) {
          const a = j * cols + i;
          const b = a + 1;
          const c = a + cols;
          const d = c + 1;
          idx.push(a, b, d, a, d, c);
          idx.push(back + a, back + d, back + b, back + a, back + c, back + d);
        }
      // costura das quatro bordas (a espessura do pano)
      const seam = (list: number[]) => {
        for (let k = 0; k < list.length - 1; k++) {
          const a = list[k];
          const b = list[k + 1];
          idx.push(a, back + a, back + b, a, back + b, b);
        }
      };
      seam(Array.from({ length: cols }, (_, i) => i).reverse());
      seam(Array.from({ length: cols }, (_, i) => nv * cols + i));
      seam(Array.from({ length: rows }, (_, j) => j * cols));
      seam(Array.from({ length: rows }, (_, j) => j * cols + nu).reverse());
      const geo = new T.BufferGeometry();
      geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
      geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      return m.mesh(geo, mat, parent, 0, 0, 0, o);
    },
  };
}

/**
 * O torneado do three deixa normal nula (ou curta) no polo e nas quinas do perfil: normaliza, e a nula vira a do eixo
 * (a auditoria cobra comprimento 1). Os amassados (`dent`) recalculam e passam por aqui de novo.
 */
export function unitNormals<G extends THREE.BufferGeometry>(geo: G): G {
  const n = geo.attributes.normal;
  const p = geo.attributes.position;
  for (let i = 0; i < n.count; i++) {
    const x = n.getX(i);
    const y = n.getY(i);
    const z = n.getZ(i);
    const l = Math.hypot(x, y, z);
    if (l > 1e-6) n.setXYZ(i, x / l, y / l, z / l);
    else n.setXYZ(i, 0, p.getY(i) >= 0 ? 1 : -1, 0);
  }
  n.needsUpdate = true;
  return geo;
}

/** UV radial de um torneado chato (prato): v = raio / `rmax`, a faixa azul do esmalte cai na borda, não no centro. */
export function uvByRadius(geo: THREE.BufferGeometry, rmax: number): void {
  const p = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setY(i, Math.min(1, Math.hypot(p.getX(i), p.getZ(i)) / rmax));
}

/** Marca o nó como solto (fica fora do lote: o jogo o move, acende ou esconde). */
export function loose<O extends THREE.Object3D>(o: O, name: string): O {
  o.name = name;
  o.userData.interactive = true;
  return o;
}
