import type * as THREE from "three";
import type { HdKit } from "../../render/hdKit";
import type { Maker } from "../../render/kit";
import type { Rgb, RoomLight, V3 } from "../../render/light/spec";
import type { PaintedSet } from "./hd.textures";
import { DOOR, LAMP, ROOM, TABLE, TABLE_CENTER } from "./places";

/**
 * A sala cinza em alta fidelidade (T0, atrás de `?hd=1`): a luz da sala para o assador, as peças novas (piso de
 * granilite, reboco e a caneca esmaltada, o canto de olhar de perto) e a chave de luz estável de cada malha. A
 * montagem continua a de `scene.ts`, com o kit de alta fidelidade.
 */

/** Cor de uma lâmpada incandescente de ~2700 K, em linear, com luminância 1. */
const K2700: Rgb = [1.47, 0.91, 0.47];
const scale = (c: Rgb, k: number): Rgb => [c[0] * k, c[1] * k, c[2] * k];

/**
 * Radiância da lâmpada: irradiância ≈ 1,2 no tampo a 0,95 m de uma esfera de 3,5 cm (E ≈ L·π·r²/d²). Calibrar pela foto.
 */
const BULB_R = 0.035;
const BULB_L = (1.2 * (LAMP.bulbY - TABLE.top) ** 2) / (Math.PI * BULB_R * BULB_R);

/** Fresta fria debaixo da porta norte (o corredor tem luz), virada para dentro da sala. */
const gapZ = DOOR.wallZ + 0.02;
const gap: [V3, V3, V3, V3] = [
  [DOOR.x0 + 0.04, 0.004, gapZ],
  [DOOR.x1 - 0.04, 0.004, gapZ],
  [DOOR.x1 - 0.04, 0.018, gapZ],
  [DOOR.x0 + 0.04, 0.018, gapZ],
];

export const CINZA_LIGHT: RoomLight = {
  room: "sala",
  main: { A: "lampada", B: "porta" },
  secondary: [null, null, null, null],
  secondaryColor: [[1, 1, 1], [1, 1, 1], [1, 1, 1], [1, 1, 1]],
  emitters: [
    { kind: "sphere", group: "A", center: [LAMP.x, LAMP.bulbY, LAMP.z], radius: BULB_R, radiance: scale(K2700, BULB_L) },
    { kind: "rect", group: "B", corners: gap, radiance: [1.4, 1.8, 2.4] },
  ],
  ambient: [0.015, 0.015, 0.017],
};

export type HdPiece = { id: string; order: number; label: string };
export const HD_PIECES: readonly HdPiece[] = [
  { id: "piso", order: 1, label: "piso de granilite (1 placa por m², 1024 px)" },
  { id: "paredes", order: 2, label: "reboco pintado de cinza (1024 px)" },
  { id: "caneca", order: 3, label: "caneca esmaltada com café na mesa" },
];

/* ------------------------------------------------------------------ caneca */

const MUG = { h: 0.095, r: 0.042, wall: 0.0026, coffee: 0.068 } as const;

/** Corpo (torneado, com espessura e borda enrolada), alça e o café, nessa ordem. Só geometria (testável). */
export function buildMugGeometry(T: typeof THREE): THREE.BufferGeometry[] {
  const { h, r, wall } = MUG;
  const p = (x: number, y: number) => new T.Vector2(x, y);
  const profile = [
    p(0, 0.003),
    p(r * 0.82, 0.0005),
    p(r * 0.9, 0),
    p(r * 0.95, 0.002),
    p(r * 0.99, 0.012),
    p(r, 0.04),
    p(r, h - 0.006),
    p(r + 0.0012, h - 0.0025),
    p(r + 0.0006, h),
    p(r - wall + 0.0004, h - 0.0005),
    p(r - wall, h - 0.004),
    p(r - wall, 0.012),
    p(r * 0.85, wall + 0.003),
    p(0, wall + 0.002),
  ];
  const body = new T.LatheGeometry(profile, 56);
  // UV: u em volta, v pela altura (a borda azul da textura cai na borda da caneca).
  const pos = body.getAttribute("position");
  const uv = body.getAttribute("uv");
  for (let i = 0; i < pos.count; i++) uv.setY(i, pos.getY(i) / h);
  const handlePath = new T.CatmullRomCurve3([
    new T.Vector3(r - 0.001, 0.078, 0),
    new T.Vector3(r + 0.016, 0.077, 0),
    new T.Vector3(r + 0.024, 0.06, 0),
    new T.Vector3(r + 0.021, 0.036, 0),
    new T.Vector3(r + 0.008, 0.026, 0),
    new T.Vector3(r - 0.001, 0.025, 0),
  ]);
  const handle = new T.TubeGeometry(handlePath, 40, 0.0045, 10, false);
  const coffee = new T.CircleGeometry(r - wall - 0.0002, 56).rotateX(-Math.PI / 2).translate(0, MUG.coffee, 0);
  return [body, handle, coffee];
}

/** A caneca pronta, com o esmalte pintado (ou um material liso nos testes). */
export function buildMug(m: Maker, kit: HdKit, enamel: PaintedSet | null): THREE.Group {
  const { T, own } = m;
  const [bodyGeo, handleGeo, coffeeGeo] = buildMugGeometry(T).map((g) => own(g));
  const mat = enamel
    ? kit.surface("cinza:esmalte", {
        map: kit.paint("cinza:esmalte:cor", (g) => g.drawImage(enamel.color, 0, 0), 512, "color"),
        normalMap: kit.paint("cinza:esmalte:normal", (g) => g.drawImage(enamel.normal, 0, 0), 512, "data"),
        ormMap: kit.paint("cinza:esmalte:orm", (g) => g.drawImage(enamel.orm, 0, 0), 512, "data"),
      })
    : kit.surface("cinza:esmalte", { color: 0xe6e1d4, roughness: 0.3 });
  const coffee = kit.surface("cinza:cafe", { color: 0x1c0f07, roughness: 0.08 });
  const g = new T.Group();
  g.name = "caneca";
  const body = new T.Mesh(bodyGeo, mat);
  const handle = new T.Mesh(handleGeo, mat);
  const top = new T.Mesh(coffeeGeo, coffee);
  for (const x of [body, handle, top]) {
    x.castShadow = true;
    x.receiveShadow = true;
  }
  g.add(body, handle, top);
  // Fica do lado de quem escreve, girada como foi largada, a alça para fora.
  g.position.set(TABLE_CENTER.x + 0.38, TABLE.top, TABLE_CENTER.z - 0.14);
  g.rotation.y = 2.3;
  return g;
}

/* ------------------------------------------------------------------ piso e paredes */

/** Material de um conjunto pintado (cor, normal, ORM) pelo kit; `repeat` em x e y. */
export function paintedSurface(kit: HdKit, key: string, set: PaintedSet, size: 512 | 1024, repeat: [number, number] = [1, 1]): THREE.MeshStandardMaterial {
  const t = (part: keyof PaintedSet, kind: "color" | "data") => {
    const tex = kit.paint(`${key}:${part}`, (g) => g.drawImage(set[part], 0, 0), size, kind);
    tex.repeat.set(repeat[0], repeat[1]);
    return tex;
  };
  return kit.surface(key, { map: t("color", "color"), normalMap: t("normal", "data"), ormMap: t("orm", "data") });
}

/** Repetição do reboco: a UV da parede vai de 0 a 1 na largura inteira (4 m) e na altura (2,6 m). */
export const PLASTER_REPEAT: [number, number] = [(ROOM.maxX - ROOM.minX) / ROOM.h, 1];

/* ------------------------------------------------------------------ chave de luz */

/**
 * Dá a cada malha de `root` uma chave de luz estável (`userData.lightKey`, pelo caminho de índices desde a raiz), sem
 * mexer no nome (outras partes procuram malhas pelo nome). Malha do lote usa o próprio nome (já único). Geometria
 * compartilhada por duas malhas é separada (`cloneGeo`): cada malha guarda a própria luz nos atributos.
 */
export function nameStatic(root: THREE.Object3D, prefix: string, cloneGeo: (g: THREE.BufferGeometry) => THREE.BufferGeometry): void {
  const seen = new Set<THREE.BufferGeometry>();
  const walk = (o: THREE.Object3D, path: string) => {
    o.children.forEach((c, i) => {
      const p = path ? `${path}.${i}` : String(i);
      const mesh = c as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.userData.lightKey = mesh.name.startsWith(`${prefix}:lote:`) ? mesh.name : `${prefix}:${p}`;
        if (seen.has(mesh.geometry)) mesh.geometry = cloneGeo(mesh.geometry);
        seen.add(mesh.geometry);
      }
      walk(c, p);
    });
  };
  walk(root, "");
}

/** O material (ou algum da lista) recebe luz assada? Emissor (`lit: false`) nunca: não é superfície que reflete. */
export const receivesBaked = (mesh: THREE.Mesh): boolean =>
  (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).some((m) => {
    const surface = m.userData.surface as { lit?: boolean; baked?: boolean } | undefined;
    return surface?.lit === true && surface.baked === true;
  });
