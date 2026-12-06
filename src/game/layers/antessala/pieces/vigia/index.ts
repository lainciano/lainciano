import type * as THREE from "three";
import type { HdKit } from "../../../../render/hdKit";
import type { Own } from "../../../types";
import { createDogAnimator, type DogAnimator, type DogInput } from "./animator";
import { applyFrame, buildDogBody, buildSkeleton } from "./body";
import { createFurMaterial, createFurShellMaterial } from "./furMaterial";
import { BONE_INDEX, BONES } from "./skeleton";

/**
 * O Vigia montado (T1, refeito na F4): corpo esculpido com o pelo no shader e a córnea, num esqueleto só, movido pelo animador. Três
 * degraus para o portão do episódio (spec §6): A completo; B igual na imagem, mas só anda de longe; C presença
 * (silhueta escura, sem pelo, olhos que brilham, só as poses). Tudo recebe a luz plana de objeto que se move, até as
 * sondas do T2.
 */

export type DogDegree = "A" | "B" | "C";
export type Dog = {
  root: THREE.Group;
  body: THREE.SkinnedMesh;
  animator: DogAnimator;
  /** `distance`: da câmera ao cachorro (m); o degrau B só anda acima de 4 m. */
  update(input: DogInput, dt: number, t: number, distance?: number): void;
  /** A chave mestra e o mosquetão na coleira (some quando a pessoa a tira). */
  setKey(visible: boolean): void;
  triangles: number;
  dispose(): void;
};

const FAR = 4;
/** Até onde as cascas de pelo aparecem (m). */
const COAT_NEAR = 3.5;

/** O que cada degrau aceita. */
export function clampInput(degree: DogDegree, input: DogInput, distance: number): DogInput {
  if (degree === "A") return input;
  if (degree === "B") return distance < FAR ? { ...input, speed: 0, turn: 0 } : input;
  return { ...input, speed: 0, turn: 0, wag: 0, lookAt: null };
}


export function createDog(T: typeof THREE, kit: HdKit, own: Own, degree: DogDegree): Dog {
  const root = new T.Group();
  root.name = "vigia";
  const built = buildDogBody(T);
  own(built.geometry);
  const { bones, skeleton } = buildSkeleton(T);
  const presence = degree === "C";

  const skin = presence
    ? kit.surface("vigia:silhueta", { color: 0x050505, roughness: 1, baked: false })
    : createFurMaterial(T, kit);
  const body = new T.SkinnedMesh(built.geometry, skin);
  body.name = "vigia-corpo";
  body.castShadow = true;
  body.receiveShadow = true;
  // recorte por campo de visão com uma esfera fixa que cobre qualquer pose (sem isso os 27 mil triângulos com ossos
  // eram desenhados mesmo fora da tela; a esfera calculada pelo three seria a da pose de ligação, não a atual)
  body.frustumCulled = true;
  body.boundingSphere = new T.Sphere(new T.Vector3(0, 0.38, 0), 0.75);
  // anda e respira: fica fora do lote estático
  body.userData.dynamic = true;
  body.add(bones[0]);
  body.bind(skeleton);
  root.add(body);
  let triangles = built.triangles;

  // Pelo com volume (F4): cascas da malha leve, recortadas em fios no shader (os cartões saíram, "porco-espinho",
  // 06/12). Só perto da câmera: de longe a silhueta não precisa e a placa agradece.
  let coat: THREE.SkinnedMesh | null = null;
  if (!presence) {
    const shellMat = createFurShellMaterial(T, kit);
    coat = new T.SkinnedMesh(built.shell, shellMat);
    coat.name = "vigia-pelo";
    coat.castShadow = false;
    coat.receiveShadow = true;
    coat.frustumCulled = true;
    coat.boundingSphere = new T.Sphere(new T.Vector3(0, 0.38, 0), 0.78);
    coat.userData.dynamic = true;
    coat.bind(skeleton, body.bindMatrix);
    root.add(coat);
    triangles += (built.shell.index as THREE.BufferAttribute).count / 3;
  }

  // córnea (A e B: brilho molhado; C: dois pontos que acendem no escuro), presa ao osso da cabeça
  const headRest = BONES[BONE_INDEX.head].head;
  const lens = own(new T.SphereGeometry(presence ? 0.006 : 0.0125, 10, 8));
  const eyeGeo = own(new T.BufferGeometry());
  {
    // a córnea envolve o olho assentado na órbita esculpida
    const parts = built.eyes.map((e) => lens.clone().translate(e[0] - headRest[0], e[1] - headRest[1], e[2] - headRest[2]));
    const pos: number[] = [];
    const nor: number[] = [];
    const idx: number[] = [];
    for (const p of parts) {
      const base = pos.length / 3;
      pos.push(...(p.attributes.position.array as Float32Array));
      nor.push(...(p.attributes.normal.array as Float32Array));
      for (const i of (p.index as THREE.BufferAttribute).array as Uint16Array) idx.push(i + base);
      p.dispose();
    }
    eyeGeo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    eyeGeo.setAttribute("normal", new T.Float32BufferAttribute(nor, 3));
    eyeGeo.setIndex(idx);
  }
  const eyeMat = presence
    ? kit.surface("vigia:olhos-brilho", { color: 0x000000, emissive: 0xffb060, emissiveIntensity: 1.4, lit: false })
    : kit.surface("vigia:cornea", { color: 0x000000, roughness: 0.04, transparent: true, opacity: 0.35, baked: false });
  const eyes = new T.Mesh(eyeGeo, eyeMat);
  eyes.name = "vigia-olhos";
  bones[BONE_INDEX.head].add(eyes);
  triangles += (eyeGeo.index as THREE.BufferAttribute).count / 3;

  const animator = createDogAnimator();
  let disposed = false;
  return {
    root,
    body,
    animator,
    triangles,
    update(input, dt, t, distance = 1) {
      const frame = animator.update(clampInput(degree, input, distance), dt, t);
      applyFrame(bones, frame);
      root.rotation.y = frame.heading;
      if (coat) coat.visible = distance < COAT_NEAR;
    },
    setKey(visible) {
      built.geometry.setDrawRange(0, visible ? Infinity : built.keyRange.start);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      root.removeFromParent();
      skeleton.dispose();
      built.geometry.dispose();
      if (!presence) skin.dispose();
      if (coat) {
        (coat.material as THREE.Material).dispose();
        built.shell.dispose();
      }
      eyeGeo.dispose();
      lens.dispose();
    },
  };
}
