import type * as THREE from "three";
import type { Maker } from "../../../render/kit";
import { ellipseRing, loftGeometry, type V3 } from "../../../render/loft";
import { chamferBox } from "../../../render/shapes";
import { createAssembly, type Cell } from "./assemble";
import { COAT_CELLS, drawCoatRackAtlas } from "./coatRack.textures";

/**
 * Cabideiro de pé com o casaco e o chapéu pork pie (B13), em código. Poste torneado de madeira escura (cinta e bolas), quatro
 * pés em cruz, quatro ganchos de latão em J no alto e a bola no topo. O CASACO é de lã marrom-oliva, longo, pendurado por um
 * cabide de madeira num gancho: o corpo é um loft de 10 anéis (ombro caído, peito, cintura, barra aberta em A) com dobras
 * verticais de pano que derivam de anel a anel e o vinco da abertura da frente; duas mangas que pendem dobradas para a
 * frente, gola alta, lapelas, três botões de chifre e o bolso de aba no quadril direito (a B16 o examina: o cartão está lá
 * dentro, sem nada à vista). O CHAPÉU é um pork pie preto de feltro: copa de topo chato com o vinco circular, aba curta
 * virada para cima, fita de gorgorão e o laço, pendurado num gancho de lado.
 *
 * Quadro local: origem no centro do poste, no chão; +y para cima; a FRENTE do casaco = +z (o gancho do casaco aponta para lá),
 * o gancho do chapéu = −x. Uma chamada de desenho (um atlas), estático (vai para o lote).
 */
export const RACK = {
  poleH: 1.78,
  /** Altura dos ganchos (a base do J) e o alcance horizontal até a ponta. */
  armY: 1.72,
  armReach: 0.14,
  footLen: 0.19,
  footW: 0.042,
} as const;

/** Anéis do corpo do casaco, do pescoço à barra: altura, meia-largura (x), meia-profundidade (z), deslocamento z, força das dobras. */
export const COAT_RINGS: readonly { y: number; a: number; b: number; cz: number; fold: number }[] = [
  { y: 1.64, a: 0.075, b: 0.052, cz: -0.012, fold: 0.0 },
  { y: 1.628, a: 0.125, b: 0.062, cz: -0.008, fold: 0.015 },
  { y: 1.605, a: 0.176, b: 0.072, cz: -0.004, fold: 0.025 },
  { y: 1.578, a: 0.205, b: 0.078, cz: 0, fold: 0.03 },
  { y: 1.5, a: 0.198, b: 0.088, cz: 0.006, fold: 0.045 },
  { y: 1.39, a: 0.186, b: 0.092, cz: 0.012, fold: 0.06 },
  { y: 1.26, a: 0.18, b: 0.094, cz: 0.014, fold: 0.07 },
  { y: 1.12, a: 0.195, b: 0.098, cz: 0.014, fold: 0.09 },
  { y: 0.97, a: 0.215, b: 0.104, cz: 0.012, fold: 0.11 },
  { y: 0.815, a: 0.238, b: 0.112, cz: 0.012, fold: 0.13 },
];
const COAT_K = 14;

/** Posição do casaco no quadro do cabideiro: o corpo pende do gancho +z, a 17 cm do eixo do poste. */
export const COAT_OFFSET = { z: 0.17 } as const;
/** Fator das dobras do pano por ângulo (0 = frente): três ondas que derivam com a altura e o vinco da frente. */
export function coatFold(angle: number, ring: number): number {
  const drift = ring * 0.55;
  const waves = 0.6 * Math.sin(5 * angle + drift) + 0.25 * Math.sin(6 * angle - 1.7 * drift + 0.8) + 0.2 * Math.sin(3 * angle + 2.4 - drift);
  return waves + coatCrease(angle);
}

/** O vinco da abertura da frente (ângulo 0): o pano entra um pouco e some a ~15° de cada lado. */
export function coatCrease(angle: number): number {
  const a = Math.atan2(Math.sin(angle), Math.cos(angle));
  return -0.55 * Math.exp(-((a / 0.13) ** 2));
}

/** z da frente do casaco em (x, y), sem dobras (para pregar as lapelas, os botões e o bolso): interpola os anéis. */
export function coatFrontZ(x: number, y: number): number {
  const rs = COAT_RINGS;
  let i = 0;
  while (i < rs.length - 2 && y < rs[i + 1].y) i++;
  const t = Math.min(1, Math.max(0, (rs[i].y - y) / (rs[i].y - rs[i + 1].y)));
  const a = rs[i].a + (rs[i + 1].a - rs[i].a) * t;
  const b = rs[i].b + (rs[i + 1].b - rs[i].b) * t;
  const cz = rs[i].cz + (rs[i + 1].cz - rs[i].cz) * t;
  return cz + b * Math.sqrt(Math.max(0, 1 - (x / a) ** 2));
}

/** O bolso de aba (quadril direito de quem veste = −x, olhando de frente): centro e tamanho (m), no quadro do casaco. */
export const COAT_POCKET = { x: -0.1, y: 0.99, w: 0.15, h: 0.046 } as const;
/** Mangas: o eixo de cada uma (do ombro ao punho) e os raios. */
export const SLEEVE = {
  axis: [
    [0.214, 1.52, 0.0],
    [0.246, 1.36, 0.02],
    [0.262, 1.19, 0.05],
    [0.262, 1.01, 0.074],
    [0.256, 0.86, 0.082],
  ] as const,
  radii: [0.054, 0.051, 0.046, 0.042, 0.038] as const,
  sides: 8,
} as const;

/** O corpo do casaco (no quadro do cabideiro): o loft dos anéis com a tampa do pescoço; a barra fica aberta. */
export function coatTorsoGeometry(T: typeof THREE): THREE.BufferGeometry {
  const rings: V3[][] = COAT_RINGS.map((rg, i) => ellipseRing(COAT_K, 0, rg.y, COAT_OFFSET.z + rg.cz, rg.a, rg.b, { power: 2.3, mod: (ang) => 1 + rg.fold * coatFold(ang, i) }));
  return loftGeometry(T, rings, { capStart: true, uv: (i, k, R, K) => [k / K, 1 - i / (R - 1)] });
}

export type CoatRackParts = {
  root: THREE.Group;
  body: THREE.Mesh;
  coat: THREE.Object3D;
  hat: THREE.Object3D;
  /** A faixa do índice do corpo que é do casaco e a que é do chapéu (o brilho da mira acende só ela). */
  ranges: Record<"coat" | "hat", { start: number; count: number }>;
};

/** Raio de cada anel do poste (y, r): base, cinta, haste fina, pescoço e a bola. */
const POLE: readonly [number, number][] = [
  [0.0, 0.036],
  [0.03, 0.036],
  [0.07, 0.027],
  [0.4, 0.024],
  [0.46, 0.032],
  [0.52, 0.024],
  [1.0, 0.022],
  [1.64, 0.021],
  [1.7, 0.03],
  [1.74, 0.021],
  [1.76, 0.034],
  [1.8, 0.03],
  [1.82, 0.01],
];

export function buildCoatRack(m: Maker): CoatRackParts {
  const { T, kit } = m;
  const root = new T.Group();
  root.name = "cabideiro";
  const A = createAssembly(T);
  const C = COAT_CELLS;
  const cell = (c: keyof typeof C): Cell => C[c];

  // ---- o cabideiro
  A.add(new T.LatheGeometry(POLE.map(([y, r]) => new T.Vector2(r, y)), 8), cell("wood"));
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    // pé: tábua baixa que sai do poste e desce para o chão na ponta
    A.add(chamferBox(T, RACK.footLen, 0.05, RACK.footW, { chamfer: 0.006, seg: 1, uv: { mode: "face" } }), cell("wood"), {
      x: Math.sin(a) * (RACK.footLen / 2 + 0.01),
      y: 0.025,
      z: Math.cos(a) * (RACK.footLen / 2 + 0.01),
      ry: a - Math.PI / 2,
      rz: 0,
    });
  }
  // ganchos em J: da altura do poste, para fora e a ponta sobe
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2; // 0 = +z (o do casaco), π/2 = +x (o do chapéu)
    const dx = Math.sin(a);
    const dz = Math.cos(a);
    const R = RACK.armReach;
    const seg = (x0: number, y0: number, x1: number, y1: number) => {
      const len = Math.hypot(x1 - x0, y1 - y0);
      const ang = Math.atan2(x1 - x0, y1 - y0);
      const c = new T.CylinderGeometry(0.0085, 0.0085, len, 5, 1, true);
      const mid = (x0 + x1) / 2;
      A.add(c, cell("brass"), { x: dx * mid, y: (y0 + y1) / 2, z: dz * mid, ...hookRot(a, ang) });
    };
    seg(0.02, RACK.armY, R * 0.8, RACK.armY + 0.004);
    seg(R * 0.8, RACK.armY + 0.004, R, RACK.armY + 0.03);
  }

  // ---- o casaco (um sub-grupo posado no quadro do cabideiro: ele pende do gancho +z)
  const coatFrom = A.triangles() * 3;
  A.add(coatTorsoGeometry(T), cell("wool"));
  // mangas: cada uma é um tubo de 5 anéis que pende do ombro e dobra para a frente no cotovelo; o punho fica aberto (tampa)
  for (const s of [-1, 1]) {
    const sleeve: V3[][] = SLEEVE.axis.map(([x, y, z], i) => ellipseRing(SLEEVE.sides, s * x, y, COAT_OFFSET.z + z, SLEEVE.radii[i], SLEEVE.radii[i] * 0.92, { power: 2.2 }));
    A.add(loftGeometry(T, sleeve, { capEnd: true, uv: (i, k, R, K) => [k / K, 1 - i / (R - 1)] }), cell("wool"));
  }
  // gola alta, aberta em cima, um pouco torta
  const collar: V3[][] = [
    ellipseRing(COAT_K, 0, 1.628, COAT_OFFSET.z - 0.008, 0.088, 0.066, { power: 2.2 }),
    ellipseRing(COAT_K, 0, 1.652, COAT_OFFSET.z - 0.016, 0.094, 0.07, { power: 2.2, mod: (ang) => 1 + 0.06 * Math.sin(3 * ang + 0.7) }),
    ellipseRing(COAT_K, 0.004, 1.672, COAT_OFFSET.z - 0.02, 0.1, 0.073, { power: 2.2, mod: (ang) => 1 + 0.09 * Math.sin(3 * ang + 0.7) }),
  ];
  A.add(loftGeometry(T, collar, { uv: (i, k, R, K) => [k / K, 1 - i / (R - 1)] }), cell("lapel"));
  // lapelas: dois losangos cosidos na frente, abrindo em V do pescoço até o peito
  for (const s of [-1, 1]) {
    const lap = new T.BufferGeometry();
    const p = (x: number, y: number): V3 => [s * x, y, COAT_OFFSET.z + coatFrontZ(x, y) + 0.006];
    const pts = [p(0.02, 1.4), p(0.105, 1.6), p(0.04, 1.632), p(0.13, 1.5)];
    lap.setAttribute("position", new T.Float32BufferAttribute(pts.flat(), 3));
    lap.setAttribute("uv", new T.Float32BufferAttribute([0.5, 0.2, 0.9, 0.0, 0.5, 0.0, 0.9, 0.1], 2));
    lap.setIndex(s > 0 ? [0, 1, 2, 0, 3, 1] : [0, 2, 1, 0, 1, 3]);
    lap.computeVertexNormals();
    A.add(lap, cell("lapel"));
  }
  // botões de chifre
  for (const y of [1.3, 1.17, 1.04]) {
    const c = new T.CircleGeometry(0.0115, 6);
    A.add(c, cell("horn"), { x: 0.022, y, z: COAT_OFFSET.z + coatFrontZ(0.022, y) + 0.004 });
  }
  // bolso de aba: a aba (grossa, de lã) e a boca escura embaixo dela
  const P = COAT_POCKET;
  const pz = COAT_OFFSET.z + coatFrontZ(P.x, P.y) + 0.005;
  A.add(chamferBox(T, P.w, P.h, 0.012, { chamfer: 0.002, seg: 1, uv: { mode: "face" } }), cell("lapel"), { x: P.x, y: P.y, z: pz, rx: -0.07, rz: 0.035 });
  // cabide: o gancho e o poste curto que saem do pescoço e passam por cima do braço do gancho
  const hookZ = RACK.armReach * 0.8;
  A.add(new T.CylinderGeometry(0.0035, 0.0035, 0.08, 4, 1, true), cell("wood"), { x: 0, y: 1.665, z: hookZ - 0.02 });
  A.add(new T.CylinderGeometry(0.0035, 0.0035, 0.03, 4, 1, true), cell("wood"), { x: 0, y: RACK.armY + 0.014, z: hookZ - 0.005, rx: Math.PI / 2 });

  const coatRange = { start: coatFrom, count: A.triangles() * 3 - coatFrom };

  // ---- o chapéu pork pie, pendurado de lado no gancho −x
  const hat = hatGeometries(T);
  // (no gancho −x, o do lado do balcão: de quem entra, o chapéu aparece à esquerda do poste, entre o cabideiro e o balcão)
  const hatAt = { x: -(RACK.armReach + 0.075), y: RACK.armY - 0.1, z: 0.0, rz: 1.15, ry: -0.15 };
  const hatFrom = A.triangles() * 3;
  A.add(hat.crown, cell("felt"), hatAt);
  A.add(hat.brim, cell("felt"), hatAt);
  A.add(hat.band, cell("ribbon"), hatAt);
  A.add(hat.bow, cell("ribbon"), hatAt);
  const hatRange = { start: hatFrom, count: A.triangles() * 3 - hatFrom };

  const mat = kit.phong({ map: m.tex("cabideiro-atlas", drawCoatRackAtlas, 256), shininess: 14, specular: 0x14110d });
  const body = m.mesh(m.own(A.build()), mat, root, 0, 0, 0, { name: "cabideiro-corpo" });
  // as duas peças que a B16 examina, como grupos vazios com o nome (os alvos): o casaco e o chapéu
  const coat = new T.Group();
  coat.name = "casaco";
  coat.position.set(0, 1.35, COAT_OFFSET.z);
  root.add(coat);
  const hatTarget = new T.Group();
  hatTarget.name = "chapeu";
  hatTarget.position.set(hatAt.x, hatAt.y, hatAt.z);
  root.add(hatTarget);
  return { root, body, coat, hat: hatTarget, ranges: { coat: coatRange, hat: hatRange } };
}

/** Rotação que leva um cilindro (eixo y) a um segmento no plano vertical do rumo horizontal `a` (0 = +z, π/2 = +x), inclinado `ang` do eixo y. */
function hookRot(a: number, ang: number): { rx: number; ry: number } {
  // ordem YXZ do assembly: primeiro inclina em x (o eixo y vai para (0, cos, sin) no plano y–z), depois ry põe o plano no rumo `a`
  return { rx: ang, ry: a };
}

/** Dimensões do pork pie (m): copa oval 19 × 16 cm, 9 cm de altura, aba de 4,5 cm virada para cima. */
export const HAT = { rx: 0.095, rz: 0.08, crownH: 0.09, brimW: 0.045, K: 12 } as const;

/** As quatro peças do chapéu, no quadro dele: origem no centro da base, +y para cima, a frente da copa = +z. */
export function hatGeometries(T: typeof THREE) {
  const { rx, rz, crownH, brimW, K } = HAT;
  const ring = (y: number, f: number) => ellipseRing(K, 0, y, 0, rx * f, rz * f, { power: 2.1 });
  // copa: lados quase retos que se alargam um pouco, ombro, o vinco circular e o fundo do prato (o topo chato afunda no meio)
  const crown = loftGeometry(
    T,
    [ring(0.004, 1), ring(0.03, 1.0), ring(0.062, 0.985), ring(crownH - 0.006, 0.955), ring(crownH, 0.89), ring(crownH - 0.008, 0.8), ring(crownH - 0.012, 0.0001)],
    // os três últimos pares (o ombro, a borda e o prato) olham para cima: referência bem abaixo, no eixo
    { uv: (i, k, R, n) => [k / n, 1 - i / (R - 1)], ref: (i, mid) => (i >= 3 ? [0, -0.1, 0] : mid) },
  );
  // aba: a cara de baixo (do pé da copa para fora), a borda e a cara de cima voltando; a ponta sobe 12 mm (aba virada)
  const brimRing = (y: number, extra: number) => ellipseRing(K, 0, y, 0, rx + extra, rz + extra, { power: 2.1 });
  const brim = loftGeometry(T, [brimRing(0.001, 0), brimRing(0.004, brimW * 0.55), brimRing(0.013, brimW), brimRing(0.017, brimW), brimRing(0.008, brimW * 0.55), brimRing(0.006, 0)], {
    uv: (i, k, R, n) => [k / n, 1 - i / (R - 1)],
    // a aba é quase horizontal: a face de baixo (pares 0 e 1) olha para baixo, a de cima (3 e 4) para cima
    ref: (i, mid) => (i <= 1 ? [0, 0.3, 0] : i >= 3 ? [0, -0.3, 0] : mid),
  });
  // fita de gorgorão em volta do pé da copa, um fio acima da aba, e o laço atrás-esquerda (uma caixinha achatada)
  const band = loftGeometry(T, [ellipseRing(K, 0, 0.012, 0, rx * 1.012, rz * 1.012, { power: 2.1 }), ellipseRing(K, 0, 0.04, 0, rx * 1.006, rz * 1.006, { power: 2.1 })], { uv: (i, k, R, n) => [k / n, 1 - i / (R - 1)] });
  const bow = chamferBox(T, 0.034, 0.03, 0.012, { chamfer: 0.002, seg: 1, uv: { mode: "face" } });
  bow.translate(-rx * 0.62, 0.028, -rz * 0.8);
  bow.rotateY(0.6);
  return { crown, brim, band, bow };
}
