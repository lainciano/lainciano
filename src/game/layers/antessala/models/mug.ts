import type * as THREE from "three";
import type { Maker } from "../../../render/kit";
import { protoColor } from "../../../render/materials";
import { atlasCell, createAssembly } from "./assemble";
import { drawMugAtlas, MUG_ATLAS, MUG_CELL } from "./mug.textures";

/**
 * Caneca de café do balcão (B10), em código: barro esmaltado âmbar com escorrido, lascas e o pé de barro cru, borda
 * gasta, interior creme com o anel de maré do café e uma alça de verdade (um arco em D que sai da parede em dois
 * pontos). 8,2 cm de diâmetro (9,4 com a alça), 9,7 cm de altura, parede de 4,5 mm.
 *
 * Duas chamadas de desenho: o corpo (um atlas de 4 células: fora, dentro, borda, barro) e a superfície do café, uma
 * malha própria 1,6 cm abaixo da borda: a cor e o brilho dela mudam com `setCoffee` (frio: escuro e fosco, com película;
 * morno: marrom brilhante). A B19 liga o vapor por cima, sem remodelar a peça.
 *
 * Quadro local: origem no centro da base (y = 0), a alça aponta para +x. O grupo é `dynamic` (a B16 o torna interativo).
 */

export const MUG = { segments: 12, height: 0.0972, rOuter: 0.0412, coffeeY: 0.078 } as const;
export type CoffeeState = "frio" | "morno";

/** Cor e brilho do café por estado (cores lidas como lineares, como todas do jogo). */
export const COFFEE = {
  frio: { color: 0x1d130b, shininess: 14, specular: 0x1a1612 },
  morno: { color: 0x2c180a, shininess: 80, specular: 0x5a4a38 },
} as const;

export type MugParts = {
  root: THREE.Group;
  body: THREE.Mesh;
  coffee: THREE.Mesh;
  /** Troca a cor e o brilho da superfície do café (o material que está de fato na malha, o gêmeo assado na sala). */
  setCoffee(state: CoffeeState): void;
};

export function buildMug(m: Maker, state: CoffeeState = "frio"): MugParts {
  const { T, kit } = m;
  const root = new T.Group();
  root.name = "caneca";
  root.userData.dynamic = true;
  const cell = (i: number) => atlasCell(MUG_ATLAS.cols, MUG_ATLAS.rows, i, 0.006);
  const A = createAssembly(T);
  const lathe = (pts: readonly (readonly [number, number])[], c: number) =>
    A.add(new T.LatheGeometry(pts.map(([r, y]) => new T.Vector2(r, y)), MUG.segments), cell(c));
  // base (o disco de baixo, de barro cru), parede de fora (afinando para o pé), borda e dentro
  lathe(
    [
      [0.0001, 0],
      [0.0335, 0],
    ],
    MUG_CELL.clay,
  );
  lathe(
    [
      [0.0335, 0],
      [0.0392, 0.008],
      [MUG.rOuter, MUG.height - 0.0047],
    ],
    MUG_CELL.outer,
  );
  lathe(
    [
      [MUG.rOuter, MUG.height - 0.0047],
      [0.0395, MUG.height],
      [0.0368, MUG.height - 0.0037],
    ],
    MUG_CELL.rim,
  );
  lathe(
    [
      [0.0368, MUG.height - 0.0037],
      [0.0352, 0.011],
      [0.0001, 0.0085],
    ],
    MUG_CELL.inner,
  );
  // alça: arco em D (meio toro achatado em x antes de girar), as pontas dentro da parede
  const handle = new T.TorusGeometry(0.0225, 0.0046, 5, 6, Math.PI);
  A.add(handle, cell(MUG_CELL.outer), { x: 0.0402, y: 0.05, rz: -Math.PI / 2, sx: 1.25 });
  const bodyMat = kit.phong({ map: m.tex("caneca", drawMugAtlas, 128), shininess: 46, specular: 0x4a3c2c });
  const body = m.mesh(m.own(A.build()), bodyMat, root, 0, 0, 0, { name: "caneca-corpo" });

  // café: um disco um pouco mais largo que o vão (a ponta some dentro da parede), olhando para cima
  const disc = new T.CircleGeometry(0.0372, MUG.segments);
  disc.rotateX(-Math.PI / 2);
  const coffeeMat = kit.phong({ color: COFFEE[state].color, shininess: COFFEE[state].shininess, specular: COFFEE[state].specular });
  const coffee = m.mesh(m.own(disc), coffeeMat, root, 0, MUG.coffeeY, 0, { name: "caneca-cafe", cast: false });
  coffee.userData.coffee = true;

  const setCoffee = (next: CoffeeState) => {
    const mat = coffee.material as THREE.MeshPhongMaterial;
    const c = COFFEE[next];
    mat.color.copy(protoColor(T, c.color));
    mat.specular.copy(protoColor(T, c.specular));
    mat.shininess = c.shininess;
  };
  return { root, body, coffee, setCoffee };
}
