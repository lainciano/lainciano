/**
 * Esqueleto do Vigia como dados (T1). Cachorro de porte médio para grande: cernelha 0,56 m, tronco 0,66 m do peito
 * à garupa (os ossos `chest` e `hips` ficam a 0,48 m um do outro, dentro dele). Referencial: origem no chão, sob o
 * meio do caminho entre `chest` e `hips`; +z é a frente, +y é cima, +x é a esquerda do cachorro. Posições de repouso
 * em pé, em metros. Puro: a malha, a IK e o animador leem daqui.
 */

export type V3 = readonly [number, number, number];
export type BoneId =
  | "root" | "hips" | "spine1" | "spine2" | "chest" | "neck1" | "neck2" | "head" | "jaw" | "tongue" | "earL" | "earR"
  | "tail1" | "tail2" | "tail3" | "tail4"
  | "scapulaL" | "upperArmL" | "foreArmL" | "pawFL" | "scapulaR" | "upperArmR" | "foreArmR" | "pawFR"
  | "thighL" | "shinL" | "hockL" | "pawHL" | "thighR" | "shinR" | "hockR" | "pawHR";
export type BoneDef = { id: BoneId; parent: BoneId | null; head: V3 };

export const DOG = { withers: 0.56, length: 0.66, head: 0.22, muzzle: 0.095, tail: 0.34, foreLeg: 0.3 } as const;

const side = (s: 1 | -1, tag: "L" | "R"): BoneDef[] => [
  { id: `scapula${tag}`, parent: "chest", head: [0.07 * s, 0.5, 0.22] },
  { id: `upperArm${tag}`, parent: `scapula${tag}`, head: [0.08 * s, 0.42, 0.26] },
  { id: `foreArm${tag}`, parent: `upperArm${tag}`, head: [0.08 * s, 0.3, 0.17] },
  { id: `pawF${tag}`, parent: `foreArm${tag}`, head: [0.08 * s, 0.06, 0.22] },
  { id: `thigh${tag}`, parent: "hips", head: [0.07 * s, 0.46, -0.24] },
  { id: `shin${tag}`, parent: `thigh${tag}`, head: [0.075 * s, 0.3, -0.16] },
  { id: `hock${tag}`, parent: `shin${tag}`, head: [0.075 * s, 0.15, -0.3] },
  { id: `pawH${tag}`, parent: `hock${tag}`, head: [0.075 * s, 0.03, -0.27] },
];

export const BONES: readonly BoneDef[] = [
  { id: "root", parent: null, head: [0, 0, 0] },
  { id: "hips", parent: "root", head: [0, 0.5, -0.24] },
  { id: "spine1", parent: "hips", head: [0, 0.505, -0.08] },
  { id: "spine2", parent: "spine1", head: [0, 0.51, 0.08] },
  { id: "chest", parent: "spine2", head: [0, 0.52, 0.24] },
  { id: "neck1", parent: "chest", head: [0, 0.55, 0.32] },
  { id: "neck2", parent: "neck1", head: [0, 0.62, 0.4] },
  { id: "head", parent: "neck2", head: [0, 0.68, 0.46] },
  { id: "jaw", parent: "head", head: [0, 0.655, 0.48] },
  { id: "tongue", parent: "jaw", head: [0, 0.655, 0.52] },
  { id: "earL", parent: "head", head: [0.055, 0.72, 0.45] },
  { id: "earR", parent: "head", head: [-0.055, 0.72, 0.45] },
  { id: "tail1", parent: "hips", head: [0, 0.5, -0.3] },
  { id: "tail2", parent: "tail1", head: [0, 0.43, -0.37] },
  { id: "tail3", parent: "tail2", head: [0, 0.34, -0.42] },
  { id: "tail4", parent: "tail3", head: [0, 0.25, -0.44] },
  ...side(1, "L"),
  ...side(-1, "R"),
];

export const BONE_INDEX = Object.fromEntries(BONES.map((b, i) => [b.id, i])) as Record<BoneId, number>;

export type Leg = "FL" | "FR" | "HL" | "HR";
/** Cadeia de cada perna: a IK resolve `root → mid → end`; `paw` é o osso da pata (na frente, o próprio carpo). */
export const LEGS: Record<Leg, { root: BoneId; mid: BoneId; end: BoneId; paw: BoneId; restFoot: V3 }> = {
  FL: { root: "upperArmL", mid: "foreArmL", end: "pawFL", paw: "pawFL", restFoot: [0.08, 0, 0.24] },
  FR: { root: "upperArmR", mid: "foreArmR", end: "pawFR", paw: "pawFR", restFoot: [-0.08, 0, 0.24] },
  HL: { root: "thighL", mid: "shinL", end: "hockL", paw: "pawHL", restFoot: [0.075, 0, -0.25] },
  HR: { root: "thighR", mid: "shinR", end: "hockR", paw: "pawHR", restFoot: [-0.075, 0, -0.25] },
};

const LEAF = 0.04;
/** Distância ao primeiro filho; folha usa 4 cm. */
export function boneLength(id: BoneId): number {
  const child = BONES.find((b) => b.parent === id);
  if (!child) return LEAF;
  const a = BONES[BONE_INDEX[id]].head;
  return Math.hypot(child.head[0] - a[0], child.head[1] - a[1], child.head[2] - a[2]);
}

export function restWorld(): Float32Array {
  const out = new Float32Array(BONES.length * 3);
  BONES.forEach((b, i) => out.set(b.head, i * 3));
  return out;
}
