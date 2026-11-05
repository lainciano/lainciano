import type * as THREE from "three";
import { breakpoints, latticeSurface } from "../shapes";
import type { Draw } from "../paint";
import type { Maker } from "./maker";
import { drawFringe, drawRugTop, RUG_VARIANTS, type RugVariant, type RugVariantId } from "./rugTextures";

/**
 * Tapete do kit (B12), promovido da sala cinza e com VARIANTE: a mesma peça (campo com faixas e gregas, medalhão, lã com
 * trama, ruga, franja nas duas pontas curtas) em cores e desgaste diferentes por `variant`, porque os itens mudam de
 * uma camada para outra. A topologia só depende da caixa e dos passos; a variante só troca as texturas (as chaves do kit
 * levam o id dela, então duas variantes nunca dividem a textura).
 *
 * Construção: o topo é uma grade (`latticeSurface`) a `pile` (7 mm) do chão, com uma ruga opcional (a lombada de um
 * tapete empurrado); as laterais descem os 7 mm acompanhando a ruga; a franja são duas fitas rente ao chão, com alfa.
 * A lateral lê a borda da própria textura do topo (a UV prende no texel da ponta: uma chamada a menos); a sala cinza
 * pede uma textura própria (`sideDraw`) para ficar idêntica a antes. Nada é coplanar com o piso (7 mm de espessura).
 */

export type RugBox = { x0: number; x1: number; z0: number; z1: number };

export type RugOptions = {
  box: RugBox;
  variant: RugVariant | RugVariantId;
  /** Espessura (m). */
  pile?: number;
  /** Lombada: centro em x no z0, quanto anda em x por metro de z, largura e altura (m). `false` = tapete liso. */
  ridge?: { x: number; lean?: number; width?: number; height?: number } | false;
  /** Passo da grade (m) perto da ruga e longe dela (sem ruga, o `fine` vale em tudo; padrão 0,05 e 0,2). */
  fine?: number;
  coarse?: number;
  /** Textura própria da lateral (a sala cinza). Sem ela, a lateral usa a borda do topo. */
  sideDraw?: Draw;
  /** Passo da grade da franja (m ao longo da ponta). */
  fringeStep?: number;
};

export type RugParts = {
  root: THREE.Group;
  top: THREE.Mesh;
  /** Altura do topo do tapete em (x, z): `pile` mais a ruga. */
  heightAt(x: number, z: number): number;
  /** As linhas da grade em x e z (para o teste e para a colisão visual). */
  xs: number[];
  zs: number[];
  /** Centro da ruga em x na altura z (ou `null` sem ruga). */
  ridgeAt(z: number): number | null;
};

const FRINGE_LEN = 0.07;

/** Une listas de linhas ordenadas sem repetir a emenda. */
const join = (...parts: number[][]) => parts.flatMap((p, i) => (i === 0 ? p : p.slice(1)));

export function buildRug(m: Maker, o: RugOptions): RugParts {
  const { T, kit } = m;
  const variant = typeof o.variant === "string" ? RUG_VARIANTS[o.variant] : o.variant;
  const { x0, x1, z0, z1 } = o.box;
  const W = x1 - x0;
  const D = z1 - z0;
  const pile = o.pile ?? 0.007;
  const fine = o.fine ?? 0.05;
  const coarse = o.coarse ?? fine;
  const root = new T.Group();
  root.name = "tapete";

  const size = 256;
  const topTex = m.tex(`tapete-${variant.id}`, drawRugTop(variant, W, D), size);
  const matOpts = { shininess: 2, specular: 0x000000 } as const;
  const top = kit.phong({ map: topTex, ...matOpts });
  const side = o.sideDraw ? kit.phong({ map: m.tex(`tapete-lado-${variant.id}`, o.sideDraw, 64), ...matOpts }) : top;
  const tufts = Math.max(8, Math.round(34 * (D / 1.1)));
  const fringe = kit.phong({ map: m.tex(`tapete-franja-${variant.id}`, drawFringe(variant, tufts), 128), alphaTest: 0.5, side: T.DoubleSide, ...matOpts });

  // ruga: lombada suave um pouco torta
  const rg = o.ridge === false || o.ridge === undefined ? null : { lean: 0, width: 0.07, height: 0.014, ...o.ridge };
  const ridgeCenter = (z: number) => (rg ? rg.x + (z - z0) * rg.lean : NaN);
  const ridge = (x: number, z: number) => {
    if (!rg) return 0;
    const t = (x - ridgeCenter(z)) / rg.width;
    return rg.height * Math.exp(-t * t);
  };
  const heightAt = (x: number, z: number) => pile + ridge(x, z);

  // a grade: fina em volta da ruga (ela precisa de ~4 cm para a lombada ler), larga no resto (20 cm, como a sala)
  let xs: number[];
  if (rg && coarse !== fine) {
    const c0 = Math.min(ridgeCenter(z0), ridgeCenter(z1)) - rg.width * 2;
    const c1 = Math.max(ridgeCenter(z0), ridgeCenter(z1)) + rg.width * 2;
    const a = Math.max(x0, c0);
    const b = Math.min(x1, c1);
    xs = a < b ? join(a > x0 ? breakpoints(x0, a, coarse) : [x0], breakpoints(a, b, fine), b < x1 ? breakpoints(b, x1, coarse) : [x1]) : breakpoints(x0, x1, coarse);
  } else {
    xs = breakpoints(x0, x1, fine);
  }
  const zs = breakpoints(z0, z1, coarse);

  const surf = latticeSurface(T, {
    us: xs,
    vs: zs,
    at: (u, v) => [u, heightAt(u, v), v],
    normal: [0, 1, 0],
    // metros do tapete: (0,0) no canto sudoeste, v para o norte (ver `drawRugTop`)
    uv: (u, v) => [(u - x0) / W, (z1 - v) / D],
  });
  surf.computeVertexNormals();
  const topMesh = m.mesh(surf, top, root, 0, 0, 0, { cast: false, name: "tapete-topo" });
  topMesh.userData.part = "topo";

  // laterais: seguem a borda do topo (com a ruga) e descem a espessura toda
  const edgeUv = 0.5 / size;
  const clampUv = (u: number) => Math.min(1 - edgeUv, Math.max(edgeUv, u));
  const skirt = (pts: [number, number][]) => {
    const positions: number[] = [];
    const uvs: number[] = [];
    let along = 0;
    for (let i = 0; i < pts.length; i++) {
      const [x, z] = pts[i];
      if (i > 0) along += Math.hypot(x - pts[i - 1][0], z - pts[i - 1][1]);
      const y = heightAt(x, z);
      positions.push(x, y, z, x, y - pile, z);
      if (o.sideDraw) uvs.push(along / 0.25, 1, along / 0.25, 0);
      else {
        const eu = clampUv((x - x0) / W);
        const ev = clampUv((z1 - z) / D);
        uvs.push(eu, ev, eu, ev);
      }
    }
    const index: number[] = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = i * 2;
      index.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
    geo.setAttribute("uv", new T.Float32BufferAttribute(uvs, 2));
    geo.setIndex(index);
    geo.computeVertexNormals();
    return geo;
  };
  // sentido anti-horário visto de cima: as faces ficam para fora
  const north = xs.map((x) => [x, z0] as [number, number]).reverse();
  const south = xs.map((x) => [x, z1] as [number, number]);
  const west = zs.map((z) => [x0, z] as [number, number]);
  const east = zs.map((z) => [x1, z] as [number, number]).reverse();
  for (const edge of [south, east, north, west]) m.mesh(skirt(edge), side, root, 0, 0, 0, { cast: false }).userData.part = "lateral";

  // franjas: 7 cm para fora de cada ponta curta, rente ao chão (2,5 mm, sem tocar o piso)
  for (const s of [-1, 1]) {
    const xe = s < 0 ? x0 : x1;
    const geo = latticeSurface(T, {
      us: breakpoints(z0, z1, o.fringeStep ?? 0.1),
      vs: [0, FRINGE_LEN / 2, FRINGE_LEN],
      at: (u, v) => [xe + s * v, 0.0025 + 0.0015 * (1 - v / FRINGE_LEN), u],
      normal: [0, 1, 0],
      uv: (u, v) => [(u - z0) / D, 1 - v / FRINGE_LEN],
    });
    m.mesh(geo, fringe, root, 0, 0, 0, { cast: false }).userData.part = "franja";
  }
  return { root, top: topMesh, heightAt, xs, zs, ridgeAt: (z) => (rg ? ridgeCenter(z) : null) };
}
