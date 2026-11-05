import type * as THREE from "three";
import type { Maker } from "../../../render/kit";
import { createAssembly } from "./assemble";
import { SHAPE_SIZE } from "./living";
import { drawShapeAtlas, SHAPE_CELLS } from "./skateboard.textures";

/**
 * Shape de skate pendurado na parede (B12), em código: tábua de 80 × 20 cm e 7 mm com as pontas redondas, o concavo leve de
 * lado a lado e as duas pontas (nariz e rabeta) dobradas para o lado da lixa, folhas de compensado no corte, a arte para o
 * quarto (frente) e a lixa com o mapa do sanatório riscado à mão no verso (a B16 vira o shape). Dois pinos de madeira
 * seguram a tábua a 6,5 cm da parede (as pontas dobradas não encostam nela).
 *
 * Quadro local (de parede): origem no centro da tábua; +x à direita de quem olha, +y para cima, +z para a sala (a arte). O
 * `deck` é solto (`dynamic`, a B16 o vira em torno de x); os pinos são estáticos (vão para o lote).
 */
export const SHAPE = {
  halfLen: SHAPE_SIZE.len / 2,
  halfWid: SHAPE_SIZE.wid / 2,
  /** A parte reta termina aqui (|x|): dali até a ponta a tábua arredonda e sobe. */
  straight: 0.3,
  /** Quanto a ponta sobe (para o lado da lixa, −z) e onde a subida começa (|x|). */
  kick: { rise: 0.04, from: 0.265 },
  /** Concavo: quanto a borda sobe em relação ao meio (m). */
  concave: 0.006,
  pegX: 0.2,
  pegR: 0.0075,
} as const;

/** Estações em |x| (da ponta ao meio): mais juntas nas pontas, onde o contorno e a subida mudam depressa. */
export const SHAPE_STATIONS = [0, 0.15, 0.265, 0.3, 0.33, 0.36, 0.385, 0.4] as const;
/** Colunas em y (−1 a 1 da meia-largura). */
const COLS = [-1, -1 / 3, 1 / 3, 1] as const;

/** Meia-largura em x: reta no meio, depois a ponta redonda de raio igual à meia-largura. */
export function halfWidthAt(x: number): number {
  const ax = Math.abs(x);
  if (ax <= SHAPE.straight) return SHAPE.halfWid;
  const t = (ax - SHAPE.straight) / (SHAPE.halfLen - SHAPE.straight);
  // a ponta nunca fecha em ponto (3 mm): um vértice onde as quatro colunas se juntam ficaria sem normal
  return Math.max(0.003, SHAPE.halfWid * Math.sqrt(Math.max(0, 1 - t * t)));
}

/** Deslocamento em z do plano médio (negativo = para a parede) em (x, y): as pontas sobem para o lado da lixa e a borda sobe no concavo. */
export function bendAt(x: number, y: number): number {
  const ax = Math.abs(x);
  const k = SHAPE.kick;
  const up = ax > k.from ? k.rise * ((ax - k.from) / (SHAPE.halfLen - k.from)) ** 1.7 : 0;
  const hw = Math.max(1e-6, halfWidthAt(x));
  return -(up + SHAPE.concave * Math.min(1, Math.abs(y) / hw) ** 2);
}

export type ShapeParts = { root: THREE.Group; deck: THREE.Mesh; pegs: THREE.Mesh };

/** A tábua: duas peles (arte em +z, lixa em −z) e a lateral entre elas. Normais suaves nas peles, planas na lateral. */
export function deckGeometry(T: typeof THREE): THREE.BufferGeometry {
  const t = SHAPE_SIZE.t / 2;
  const xs = [...SHAPE_STATIONS.slice(1).reverse().map((v) => -v), ...SHAPE_STATIONS];
  const pos: number[] = [];
  const uvs: number[] = [];
  const idx: number[] = [];
  const cells = SHAPE_CELLS;
  const uvOf = (cell: (typeof cells)["art"], uu: number, vv: number) => [cell.u0 + uu * (cell.u1 - cell.u0), cell.v0 + vv * (cell.v1 - cell.v0)] as const;
  const skin = (side: 1 | -1) => {
    const base = pos.length / 3;
    for (const x of xs) {
      const hw = halfWidthAt(x);
      for (const c of COLS) {
        const y = c * hw;
        pos.push(x, y, bendAt(x, y) + side * t);
        // arte: u para a direita, v para cima. verso: v invertido (o mapa se lê em pé quando a tábua é virada em torno de x)
        const u = (x + SHAPE.halfLen) / SHAPE_SIZE.len;
        const v = side === 1 ? (y + SHAPE.halfWid) / SHAPE_SIZE.wid : (SHAPE.halfWid - y) / SHAPE_SIZE.wid;
        const uv = uvOf(side === 1 ? cells.art : cells.map, u, v);
        uvs.push(uv[0], uv[1]);
      }
    }
    const n = COLS.length;
    for (let i = 0; i < xs.length - 1; i++) {
      for (let j = 0; j < n - 1; j++) {
        const a = base + i * n + j;
        const b = a + 1;
        const c = a + n;
        const d = c + 1;
        // +z: x para a direita, y para cima ⇒ (a, c, d) anti-horário visto de +z; o verso inverte
        if (side === 1) idx.push(a, c, d, a, d, b);
        else idx.push(a, d, c, a, b, d);
      }
    }
  };
  skin(1);
  const frontEnd = pos.length / 3;
  skin(-1);
  const backStart = frontEnd;
  // a lateral: as duas colunas de fora ligam a pele da frente à do verso (faixa de compensado)
  const n = COLS.length;
  const edgeBase = pos.length / 3;
  let e = 0;
  for (const col of [0, n - 1]) {
    for (let i = 0; i < xs.length; i++) {
      for (const front of [true, false]) {
        const src = (front ? 0 : backStart) + i * n + col;
        pos.push(pos[src * 3], pos[src * 3 + 1], pos[src * 3 + 2]);
        const uv = uvOf(cells.edge, (xs[i] + SHAPE.halfLen) / SHAPE_SIZE.len, front ? 1 : 0);
        uvs.push(uv[0], uv[1]);
        e++;
      }
    }
  }
  void e;
  const per = xs.length * 2;
  for (let c = 0; c < 2; c++) {
    for (let i = 0; i < xs.length - 1; i++) {
      const a = edgeBase + c * per + i * 2; // frente em i
      const b = a + 1; // verso em i
      const d = a + 2; // frente em i+1
      const f = a + 3; // verso em i+1
      // coluna y negativa (c = 0): a normal aponta para −y; a de y positiva (c = 1) para +y
      if (c === 0) idx.push(a, b, f, a, f, d);
      else idx.push(a, d, f, a, f, b);
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new T.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

export function buildSkateboard(m: Maker): ShapeParts {
  const { T, kit } = m;
  const root = new T.Group();
  root.name = "shape";
  const mat = kit.phong({ map: m.tex("shape-atlas", drawShapeAtlas, 256), shininess: 40, specular: 0x2a241c });
  const deck = m.mesh(m.own(deckGeometry(T)), mat, root, 0, 0, 0, { name: "shape-tabua", cast: false });
  deck.userData.dynamic = true;
  // pinos de madeira: do fundo da parede até o verso da tábua (que é onde −z da tábua encosta)
  const A = createAssembly(T);
  const edge = SHAPE_CELLS.edge;
  for (const s of [-1, 1]) {
    A.add(new T.CylinderGeometry(SHAPE.pegR, SHAPE.pegR, SHAPE_SIZE.peg, 6, 1, true), edge, { x: s * SHAPE.pegX, y: 0, z: -(SHAPE_SIZE.peg / 2) - SHAPE_SIZE.t / 2 + 0.0005, rx: Math.PI / 2 });
  }
  const pegs = m.mesh(m.own(A.build()), mat, root, 0, 0, 0, { name: "shape-pinos", cast: false });
  return { root, deck, pegs };
}
