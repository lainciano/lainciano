import type * as THREE from "three";
import type { Maker } from "../../../render/kit";
import { chamferBox } from "../../../render/shapes";
import { mergeGeometries, type MergePart } from "../../../render/slab";

/**
 * O que a gaveta guarda (B18): a chave de corda de latão (haste de 6 cm com a ponta quadrada e o aro de pegar) e o bilhete
 * à mão (uma folha dobrada de 11 × 7 cm). São filhos da gaveta (acompanham o deslizar). Quadro da gaveta: origem no
 * centro da frente, o interior para −x, o fundo da caixa em y ≈ −5,5 cm.
 */

const FLOOR_Y = -0.0545;
export const DRAWER_KEY_AT = { x: -0.17, y: FLOOR_Y + 0.0035, z: 0.09, ry: 0.5 } as const;
export const DRAWER_NOTE_AT = { x: -0.2, y: FLOOR_Y + 0.0012, z: -0.07, ry: -0.2 } as const;

export type WindingParts = { key: THREE.Group; note: THREE.Group };

export function buildDrawerContents(m: Maker, drawer: THREE.Object3D): WindingParts {
  const { T, kit } = m;
  const brass = kit.phong({ color: 0xb08d3a, shininess: 80, specular: 0x6a5a2a });
  const paper = kit.phong({ color: 0xd9cdb0, shininess: 6, specular: 0x0a0a0a });
  // cada peça numa malha só (uma chamada de desenho: a gaveta fechada esconde as duas, mas o quadro as conta)
  const at = (geo: THREE.BufferGeometry, x: number, y: number, z: number, rz = 0): MergePart => ({
    geo,
    matrix: new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(0, 0, rz)), new T.Vector3(1, 1, 1)),
  });
  const face = { seg: 1, uv: { mode: "face" } } as const;
  // chave deitada, ao longo de z: haste, ponta quadrada de um lado, aro do outro
  const key = new T.Group();
  key.name = "chave-corda";
  const shaft = new T.CylinderGeometry(0.0028, 0.0028, 0.05, 6);
  shaft.rotateX(Math.PI / 2);
  const bow = new T.TorusGeometry(0.0095, 0.0025, 5, 10);
  const keyParts = [at(shaft, 0, 0, 0), at(chamferBox(T, 0.0075, 0.0075, 0.014, { chamfer: 0.0008, ...face }), 0, 0, -0.03), at(bow, 0, 0, 0.035)];
  m.mesh(mergeGeometries(T, keyParts), brass, key, 0, 0, 0, { name: "chave-malha", cast: false });
  for (const p of keyParts) p.geo.dispose();
  key.position.set(DRAWER_KEY_AT.x, DRAWER_KEY_AT.y, DRAWER_KEY_AT.z);
  key.rotation.y = DRAWER_KEY_AT.ry;
  drawer.add(key);
  // bilhete dobrado: duas folhas finas com a dobra ao meio
  const note = new T.Group();
  note.name = "bilhete-corda";
  const noteParts = [at(chamferBox(T, 0.055, 0.0016, 0.07, { chamfer: 0.0003, ...face }), -0.0275, 0, 0), at(chamferBox(T, 0.055, 0.0016, 0.07, { chamfer: 0.0003, ...face }), 0.0275, 0.0013, 0, 0.04)];
  m.mesh(mergeGeometries(T, noteParts), paper, note, 0, 0, 0, { name: "bilhete-malha", cast: false });
  for (const p of noteParts) p.geo.dispose();
  note.position.set(DRAWER_NOTE_AT.x, DRAWER_NOTE_AT.y, DRAWER_NOTE_AT.z);
  note.rotation.y = DRAWER_NOTE_AT.ry;
  drawer.add(note);
  // caixas de acerto invisíveis, maiores que as peças (uma haste de 5 mm não se acerta com o dedo): a mira e o toque as usam
  const hitMat = m.own(new T.MeshBasicMaterial({ visible: false }));
  for (const [parent, w, h, d, name] of [[key, 0.05, 0.03, 0.1, "alvo:chave-corda"], [note, 0.12, 0.03, 0.09, "alvo:bilhete-corda"]] as const) {
    const box = new T.Mesh(m.own(new T.BoxGeometry(w, h, d)), hitMat);
    box.position.y = 0.012;
    box.name = name;
    box.castShadow = false;
    box.receiveShadow = false;
    parent.add(box);
  }
  return { key, note };
}
