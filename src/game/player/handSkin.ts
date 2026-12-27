import type * as THREE from "three";

/**
 * Malha com ossos das mãos (B14): cada mão era ~25 malhas (nó, falange, unha, palma, manga), cada uma uma chamada de
 * desenho; agora as peças se fundem numa geometria só, com pele e manga como os dois únicos materiais, e cada vértice
 * aponta para no máximo 2 ossos. Os ossos são os mesmos nós da hierarquia de antes (juntas, polegar), então
 * `handsAnim`, a inércia e as poses continuam mexendo no mesmo lugar. Aqui só há conta: nada roda por quadro.
 *
 * A pose de ligação é a de criação: dedos retos, ossos do polegar parados no `handR`. O espaço da geometria é o do
 * `root` da mão (`mesh.bind` com matriz identidade); no modo `attached` o resultado independe de onde a malha está.
 */

/** Região de um atlas: u0, v0, u1, v1. */
export type UvRect = readonly [number, number, number, number];
export const WHOLE_UV: UvRect = [0, 0, 1, 1];

/** Osso principal e vizinho (−1 sem vizinho) com seus pesos: `wa + wb = 1`. */
export type SkinWeight = { a: number; b: number; wa: number; wb: number };

export const rigidWeight = (bone: number): SkinWeight => ({ a: bone, b: -1, wa: 1, wb: 0 });

/** Peso dividido no anel da junta: as falanges vizinhas dividem o anel e a pele não abre ao dobrar. */
const JOINT_SHARE = 0.5;
const RING_EPS = 1e-4;

/** Peso de um anel da falange pela posição `u` ao longo dela (0 na junta de trás, 1 na da frente). */
export function ringWeight(u: number, own: number, prev: number | null, next: number | null): SkinWeight {
  const neighbor = u <= RING_EPS ? prev : u >= 1 - RING_EPS ? next : null;
  return neighbor === null ? rigidWeight(own) : { a: own, b: neighbor, wa: 1 - JOINT_SHARE, wb: JOINT_SHARE };
}

export type MergePiece = {
  geo: THREE.BufferGeometry;
  /** Da peça para o espaço da malha. */
  matrix: THREE.Matrix4;
  material: number;
  rect: UvRect;
  /** Sem `weight`: a peça inteira neste osso. Sem osso nenhum (malha rígida), ignorado. */
  bone?: number;
  /** Peso por vértice, com a posição no espaço da peça. */
  weight?: (x: number, y: number, z: number) => SkinWeight;
  /** Pesos prontos (dois ossos por vértice, índices do esqueleto): a malha esculpida (F4) já os traz. */
  skin?: { index: ArrayLike<number>; weight: ArrayLike<number> };
};

/** Atributos extras que a fusão carrega quando alguma peça os tem (as outras recebem 1). */
const EXTRA = [
  ["color", 3, 1],
  ["aSkin", 2, 1],
  ["aNail", 2, -9],
  ["aJoint", 4, 0],
  ["aPalm", 4, 0],
  ["aCloth", 3, 0],
] as const;

/** Onde cada peça foi parar no buffer de vértices. */
export type VertexRange = { start: number; count: number };

/**
 * Funde as peças numa geometria, em ordem de material (um grupo, uma chamada de desenho, por material), com as UVs
 * levadas à região do atlas. `skin` acrescenta `skinIndex` e `skinWeight`.
 */
export function mergePieces(T: typeof THREE, pieces: readonly MergePiece[], skin: boolean): { geometry: THREE.BufferGeometry; ranges: Map<MergePiece, VertexRange> } {
  const position: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  const skinIndex: number[] = [];
  const skinWeight: number[] = [];
  const index: number[] = [];
  const extras = EXTRA.filter(([name]) => pieces.some((p) => p.geo.getAttribute(name)));
  const extra = extras.map(() => [] as number[]);
  const ranges = new Map<MergePiece, VertexRange>();
  const geometry = new T.BufferGeometry();
  const v = new T.Vector3();
  const n = new T.Vector3();
  const normalMatrix = new T.Matrix3();
  const materials = [...new Set(pieces.map((p) => p.material))].sort((a, b) => a - b);
  for (const material of materials) {
    const groupStart = index.length;
    for (const piece of pieces) {
      if (piece.material !== material) continue;
      const pos = piece.geo.getAttribute("position");
      const nor = piece.geo.getAttribute("normal");
      const tex = piece.geo.getAttribute("uv");
      const start = position.length / 3;
      normalMatrix.getNormalMatrix(piece.matrix);
      const [u0, v0, u1, v1] = piece.rect;
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i);
        if (skin && piece.skin) {
          const s = piece.skin;
          skinIndex.push(s.index[i * 4], s.index[i * 4 + 1], 0, 0);
          skinWeight.push(s.weight[i * 4], s.weight[i * 4 + 1], 0, 0);
        } else if (skin) {
          const w = piece.weight ? piece.weight(v.x, v.y, v.z) : rigidWeight(piece.bone ?? 0);
          skinIndex.push(w.a, Math.max(0, w.b), 0, 0);
          skinWeight.push(w.wa, w.wb, 0, 0);
        }
        extras.forEach(([name, size, fallback], e) => {
          const a = piece.geo.getAttribute(name);
          for (let k = 0; k < size; k++) extra[e].push(a ? a.getComponent(i, k) : fallback);
        });
        v.applyMatrix4(piece.matrix);
        n.fromBufferAttribute(nor, i).applyMatrix3(normalMatrix).normalize();
        position.push(v.x, v.y, v.z);
        normal.push(n.x, n.y, n.z);
        uv.push(u0 + tex.getX(i) * (u1 - u0), v0 + tex.getY(i) * (v1 - v0));
      }
      const src = piece.geo.getIndex();
      const total = src ? src.count : pos.count;
      for (let i = 0; i < total; i++) index.push(start + (src ? src.getX(i) : i));
      ranges.set(piece, { start, count: pos.count });
    }
    geometry.addGroup(groupStart, index.length - groupStart, material);
  }
  geometry.setAttribute("position", new T.Float32BufferAttribute(position, 3));
  geometry.setAttribute("normal", new T.Float32BufferAttribute(normal, 3));
  geometry.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  extras.forEach(([name, size], e) => geometry.setAttribute(name, new T.Float32BufferAttribute(extra[e], size)));
  if (skin) {
    geometry.setAttribute("skinIndex", new T.Uint16BufferAttribute(skinIndex, 4));
    geometry.setAttribute("skinWeight", new T.Float32BufferAttribute(skinWeight, 4));
  }
  geometry.setIndex(index);
  return { geometry, ranges };
}

export type PieceOptions = {
  at?: readonly [number, number, number];
  rot?: readonly [number, number, number];
  scale?: readonly [number, number, number];
};

/** Matriz local de uma peça (posição, giro XYZ e escala). */
export function pieceMatrix(T: typeof THREE, o: PieceOptions): THREE.Matrix4 {
  const [x, y, z] = o.at ?? [0, 0, 0];
  const [rx, ry, rz] = o.rot ?? [0, 0, 0];
  const [sx, sy, sz] = o.scale ?? [1, 1, 1];
  return new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz, "XYZ")), new T.Vector3(sx, sy, sz));
}

/** Vértices de um pedaço da malha (o teste geométrico dos dedos e do polegar lê daqui). */
export type SkinSelection = { mesh: THREE.SkinnedMesh; ranges: VertexRange[] };

export type SkinPiece = { material: number; rect: UvRect; weight?: MergePiece["weight"]; skin?: MergePiece["skin"] } & PieceOptions;

export type SkinBuilder = {
  /** Osso novo, ligado a `parent` se vier (montar antes de ligar, para o `lookAt` local valer). */
  bone(parent?: THREE.Object3D): THREE.Bone;
  index(bone: THREE.Bone): number;
  /** Peça presa a um osso. A geometria é consumida na `build`. */
  piece(geo: THREE.BufferGeometry, bone: THREE.Bone, o: SkinPiece): MergePiece;
  /** Funde tudo e liga o esqueleto, com os ossos na pose de ligação. Chamar uma vez, antes da primeira pose. */
  build(root: THREE.Object3D, materials: THREE.Material[], name: string): { mesh: THREE.SkinnedMesh; select(pieces: readonly MergePiece[]): SkinSelection; triangles(material: number): number };
};

export function createSkinBuilder(T: typeof THREE): SkinBuilder {
  const bones: THREE.Bone[] = [];
  const ids = new Map<THREE.Bone, number>();
  const pending: { piece: MergePiece; local: THREE.Matrix4 }[] = [];
  return {
    bone(parent) {
      const b = new T.Bone();
      ids.set(b, bones.length);
      bones.push(b);
      parent?.add(b);
      return b;
    },
    index: (bone) => ids.get(bone) as number,
    piece(geo, bone, o) {
      const piece: MergePiece = { geo, matrix: new T.Matrix4(), material: o.material, rect: o.rect, bone: ids.get(bone) as number, weight: o.weight, skin: o.skin };
      pending.push({ piece, local: pieceMatrix(T, o) });
      return piece;
    },
    build(root, materials, name) {
      root.updateWorldMatrix(true, true);
      const rootInverse = new T.Matrix4().copy(root.matrixWorld).invert();
      const bind = bones.map((b) => new T.Matrix4().multiplyMatrices(rootInverse, b.matrixWorld));
      for (const { piece, local } of pending) piece.matrix.multiplyMatrices(bind[piece.bone as number], local);
      const pieces = pending.map((p) => p.piece);
      const { geometry, ranges } = mergePieces(T, pieces, true);
      for (const p of pieces) p.geo.dispose();
      const mesh = new T.SkinnedMesh(geometry, materials);
      mesh.name = name;
      // a caixa da geometria é a da pose de ligação (dedos retos): o recorte por frustum erraria a mão
      mesh.frustumCulled = false;
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      root.add(mesh);
      mesh.bind(new T.Skeleton(bones, bind.map((m) => m.clone().invert())), new T.Matrix4());
      return {
        mesh,
        select: (list) => ({ mesh, ranges: list.map((p) => ranges.get(p) as VertexRange) }),
        triangles: (material) => geometry.groups.filter((g) => g.materialIndex === material).reduce((sum, g) => sum + g.count / 3, 0),
      };
    },
  };
}
