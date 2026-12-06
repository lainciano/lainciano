import type * as THREE from "three";
import { protoColor, type MaterialKit } from "../render/materials";
import { chamferBox } from "../render/shapes";
import { createHandsAnim, MAX_PRESSES, type HandsInput, type HandsPose, type IdleKind, type PhoneState } from "./handsAnim";
import { createSkinBuilder, mergePieces, pieceMatrix, ringWeight, WHOLE_UV, type MergePiece, type PieceOptions, type SkinSelection, type UvRect } from "./handSkin";
import { ATLAS, drawSkinAtlas, drawSleeveAtlas, drawTorchAtlas, knob, nailCap, palmGeo, phalanx, SKIN_TILES, sleeveGeo, SLEEVE_TILES, TORCH_TILES } from "./handsParts";
import { solveGrip } from "./handGrip";
import { CLS_FINGER, CLS_THUMB, sculptRight } from "./handRig";
import { createSkinMaterial } from "./skinMaterial";
import { createPhoneModel, type PhoneKey, type PhoneKind, type PhoneModel } from "./phone";
import { createPhoneHold, createThumbSolver, GRIP_OF, LID_CLEARANCE, LTHUMB, THUMB_CMC } from "./phoneHold";

/**
 * Mãos presas à câmera e o corpo que só projeta sombra (T8, rodadas 3 e 4: a lanterna fica NA mão).
 *
 * Empunhadura (mão direita, lanterna para a frente, eixo −z no grupo `grip`): dorso e nós do lado de fora do tubo;
 * os quatro dedos (falanges afiladas, levemente curvas, de seção oval, com nós, pontas redondas e unhas) dão a volta
 * por baixo e sobem pelo lado esquerdo; o polegar sai da base carnuda (tenar), passa por cima em duas falanges e
 * pousa no botão de borracha; a cabeça (sino, aro, refletor e lente) fica à frente do indicador e a tampa de trás,
 * com a argola do cordão, passa do mindinho; pulso afilando para o antebraço, na manga com dobras e costura.
 * Cada falange segue um polígono circunscrito ao tubo, afastado dele pela folga do nó (1,06·r0 + 0,4 mm: a pele
 * fica a 2,4–3,6 mm da superfície, não encostada): abraça sem atravessar (teste geométrico). Apertar a
 * pegada não fecha mais as juntas (só afrouxar abre); o aperto aparece no polegar.
 * - A `SpotLight` (sombra 512²) sai da cabeça; apagada, intensidade 0 e o mapa de sombra não é redesenhado.
 * - A animação é toda do `handsAnim.ts` (puro); aqui só se aplica a pose (sem alocar por quadro).
 * - Desenho (B14, `handSkin.ts`): cada mão é uma `SkinnedMesh` (pele e manga, 2 chamadas); as juntas e os pedaços do
 *   polegar são ossos. A lanterna é uma malha só (atlas e lente) e a cúpula do botão, que afunda, a única peça solta.
 *   Elas não projetam sombra (quem projeta é o corpo), então a malha com ossos não entra na passada de sombra.
 * - Corpo: tronco, braços e pernas com `colorWrite`/`depthWrite` desligados (só a sombra aparece).
 */

export type HandsUpdate = {
  moving: boolean;
  run: boolean;
  bob: number;
  crouch: boolean;
  panel: boolean;
  aiming: boolean;
  yawRate?: number;
  pitchRate?: number;
  /** Fator da lanterna de perto (0..1, `flashNear.ts`): 1 longe de tudo. */
  near?: number;
};
export type StudioView = { hand: "right" | "left" | "phone" | "grip"; angle: "front" | "left" | "right" | "top" | "back"; lid?: number };

export type HandsRig = {
  grip: THREE.Group;
  tubeR: number;
  /** Falanges, nós e pontas dos dedos que abraçam o tubo (vértices na malha da mão). */
  fingers: SkinSelection;
  thumbTip: THREE.Object3D;
  /** Tenar, falanges, nó, ponta e unha do polegar (vértices na malha da mão). */
  thumb: SkinSelection;
  button: THREE.Object3D;
  flash: THREE.SpotLight;
  /** z (no `grip`) da frente da cabeça. */
  headFront: number;
  /** Triângulos de cada mão (sem a manga e sem a lanterna). */
  triangles: { right: number; left: number };
  /** Marcadores nas pontas: 4 dedos e polegar da direita, 4 dedos e polegar da esquerda (o teste de poses lê daqui). */
  tips: THREE.Object3D[];
};

export type Hands = {
  flash: THREE.SpotLight;
  /** Corpo de sombra: o controlador posiciona (pés do jogador, yaw). */
  body: THREE.Group;
  /** Polegar clica o botão; a luz troca logo depois. Barrado com painel/celular aberto (devolve false). */
  toggleFlash(): boolean;
  flashOn(): boolean;
  reach(seconds?: number): void;
  setVisible(visible: boolean): void;
  /** Movimento reduzido em execução (preferência do sistema ou ajuste de balanço). */
  setReduced(v: boolean): void;
  update(dt: number, s: HandsUpdate): void;
  state(): { mode: string; flashOn: boolean; idle: IdleKind; holster: number; light: number; phone: PhoneState; reduced: boolean; inertia: { yaw: number; pitch: number } };
  /**
   * Celular (T11): `open` sobe a mão esquerda com o aparelho fechado e o polegar empurra a tampa; `close` fecha e
   * desce; `press(tecla)` leva o polegar à tecla, que afunda e volta (devolve se aceitou). O aparelho (`phone.ts`)
   * nasce no primeiro `open` e é reaproveitado; a pose de segurar encaixa a tela no campo de visão do FOV em vigor.
   */
  phone(action: "open" | "close"): void;
  press(key: PhoneKey): boolean;
  /** Teclas que chegaram ao fundo no último `update` (cópia não: o array é reaproveitado). */
  keysFired(): readonly string[];
  /** Fração mínima da altura do quadro para a tela (janela baixa: LCD legível); 0,27 a 0,42. */
  setPhoneFrac(f: number): void;
  /**
   * Monta o aparelho já (ocioso, antes da 1ª abertura) e roda `compile` com ele e a mão esquerda visíveis por um
   * instante (só durante a chamada, que percorre a cena de forma síncrona): os programas ficam prontos.
   */
  preparePhone(compile: () => void): void;
  /** Cantos da tela interna no mundo (sup.-esq., sup.-dir., inf.-dir., inf.-esq.), só com a tampa aberta. */
  phoneScreen(out: THREE.Vector3[]): boolean;
  debug: {
    setStill(v: boolean): void;
    /** Fotos: a animação só anda pelos passos do debug. */
    setPaused(v: boolean): void;
    forceIdle(kind: Exclude<IdleKind, "none">): void;
    step(seconds: number, input: Partial<HandsUpdate>): void;
    /** Fotos: mostra uma mão no meio da tela num ângulo fixo; `null` volta ao normal. */
    view(v: StudioView | null): void;
    rig(): HandsRig;
    /** O aparelho (null antes do primeiro `open`) e a ponta do polegar esquerdo no mundo. */
    phone(): { model: PhoneModel; thumbTip: THREE.Vector3; thumbBones: { proximal: number; distal: number } } | null;
  };
  dispose(): void;
};

export type HandsOptions = {
  seed: number;
  reduced: boolean;
  still: boolean;
  flashOn: boolean;
  /** Aparelho na mão: o slider, ou o flip da T11 (`?debug=1&celular=flip`). */
  phoneKind?: PhoneKind;
  onClick?: () => void;
  /** Uma tecla do celular afundou (som): vem do evento `key:<nome>` do rig, no quadro em que ela cede. */
  onKey?: (key: string) => void;
};

/**
 * Lanterna (valores do protótipo, luz física recalibrada) e a receita de sombra da T6 para um mapa de 512². A
 * intensidade 1,1π do protótipo estourava o círculo em branco a menos de 1 m: 0,7π mantém o círculo legível.
 */
export const FLASH = { color: 0xfff0d8, intensity: 0.7 * Math.PI, distance: 8, angle: 0.42, penumbra: 0.55, decay: 1.2 } as const;
/**
 * `normalBias` 0,005 ≈ 1–1,5 texel a 2–3 m (o 0,03 do protótipo descolava a sombra); paredes oeste e norte de
 * raspão com a lanterna acesa: diferença 0 contra 0,2 (sem acne). `near` 0,1, não o 0,5 da pendente: com 0,5 o que
 * fica a < 0,5 m da lente deixa de barrar a luz (olho a 0,6 m do caderno: a mesa deixa o facho passar e acende a
 * parede atrás; diferença média 0,74). Imagem: `t8-lanterna-near-e-acne.png`.
 */
export const FLASH_SHADOW = { mapSize: 512, near: 0.1, far: 8, bias: -0.0005, normalBias: 0.005 } as const;

/** Lanterna no grupo `grip` (eixo −z para a frente), em metros. */
export const TORCH = {
  r: 0.0165,
  knurl: [-0.02, 0.045],
  band: [-0.046, -0.02],
  head: [-0.092, -0.046],
  headR: 0.024,
  tail: [0.045, 0.058],
  button: { angle: 1.75, z: -0.033 },
} as const;

/** Dedos: posição ao longo do tubo, raio na base e na ponta, falanges (o anelar e o mindinho mais curtos). */
const FINGERS = [
  { z: -0.012, r0: 0.0088, r1: 0.0068, l: [0.04, 0.024, 0.02] },
  { z: 0.006, r0: 0.0091, r1: 0.007, l: [0.044, 0.027, 0.021] },
  { z: 0.023, r0: 0.0086, r1: 0.0066, l: [0.04, 0.024, 0.019] },
  { z: 0.038, r0: 0.0076, r1: 0.0058, l: [0.031, 0.019, 0.016] },
] as const;
/** Escala das mãos no quadro (a silhueta precisa ler no canto sem tapar a cena). */
const HAND_SCALE = 1.12;

/** Índices dos materiais das mãos e da lanterna. */
const SKIN = 0;
const SLEEVE = 1;
const TORCH_BODY = 0;
const TORCH_LENS = 1;

export function createHands(three: typeof THREE, kit: MaterialKit, camera: THREE.Camera, scene: THREE.Scene, o: HandsOptions): Hands {
  const T = three;
  const geometries: THREE.BufferGeometry[] = [];
  const g = <G extends THREE.BufferGeometry>(geo: G): G => {
    geometries.push(geo);
    return geo;
  };
  const meshes: THREE.Mesh[] = [];
  const cbox = (w: number, h: number, d: number, c: number) => chamferBox(T, w, h, d, { chamfer: c, seg: 20, uv: { mode: "face" } });

  // pele um pouco mais clara e com um leve brilho próprio: a silhueta lê contra o fundo escuro. Pele, dorso e unha
  // dividem um atlas (um material, uma chamada de desenho); o mesmo para a manga e o punho e para o corpo da lanterna.
  const skin = kit.phong({ map: kit.texture("jogador:pele", drawSkinAtlas, ATLAS), shininess: 16, specular: 0x1a100c, emissive: 0x120a07 });
  const sleeve = kit.phong({ map: kit.texture("jogador:manga", drawSleeveAtlas, ATLAS), shininess: 4, emissive: 0x050505 });
  const torchBody = kit.phong({ map: kit.texture("jogador:lanterna", drawTorchAtlas, ATLAS), shininess: 45, specular: 0x202024 });
  // alumínio anodizado: metal de verdade (reflete o ambiente), não plástico fosco
  if ((torchBody as unknown as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
    const metal = torchBody as unknown as THREE.MeshStandardMaterial;
    metal.metalness = 0.35;
    metal.roughness = 0.38;
  }
  const rubber = kit.phong({ color: 0x0e0e0e, shininess: 4 });
  const lens = kit.basic({ color: 0x4a4740 });

  /* ------------------------------------------------ mão direita com a lanterna */
  const gripSol = solveGrip(FINGERS, TORCH.r);
  const right = new T.Group();
  right.name = "mao-direita";
  right.scale.setScalar(HAND_SCALE);
  camera.add(right);
  const grip = new T.Group();
  right.add(grip);

  const along = Math.PI / 2;
  const torchPieces: MergePiece[] = [];
  const torchPiece = (geo: THREE.BufferGeometry, rect: UvRect, o: PieceOptions, material = TORCH_BODY, parent?: THREE.Matrix4) => {
    const matrix = pieceMatrix(T, o);
    if (parent) matrix.premultiply(parent);
    torchPieces.push({ geo, matrix, material, rect });
  };
  const tube = (r0: number, r1: number, z0: number, z1: number, rect: UvRect, seg = 48, hs = 1) =>
    torchPiece(new T.CylinderGeometry(r1, r0, z1 - z0, seg, hs), rect, { at: [0, 0, (z0 + z1) / 2], rot: [along, 0, 0] });
  tube(TORCH.r, TORCH.r, TORCH.knurl[0], TORCH.knurl[1], TORCH_TILES.knurl, 48, 3);
  tube(TORCH.r, TORCH.r, TORCH.band[0], TORCH.band[1], TORCH_TILES.anodized, 48, 2);
  const bellProfile = [
    [TORCH.r, 0],
    [TORCH.r + 0.0008, 0.012],
    [TORCH.headR - 0.001, 0.034],
    [TORCH.headR, TORCH.head[1] - TORCH.head[0]],
  ].map(([r, y]) => new T.Vector2(r, y));
  torchPiece(new T.LatheGeometry(bellProfile, 48), TORCH_TILES.anodized, { at: [0, 0, TORCH.head[1]], rot: [-along, 0, 0] });
  torchPiece(new T.TorusGeometry(TORCH.headR - 0.0015, 0.0022, 10, 56), TORCH_TILES.bezel, { at: [0, 0, TORCH.head[0]] });
  torchPiece(new T.RingGeometry(0.0075, TORCH.headR - 0.003, 48), TORCH_TILES.reflector, { at: [0, 0, TORCH.head[0] + 0.0012], rot: [0, Math.PI, 0] });
  torchPiece(new T.CircleGeometry(0.0078, 40), WHOLE_UV, { at: [0, 0, TORCH.head[0] + 0.0008], rot: [0, Math.PI, 0] }, TORCH_LENS);
  tube(TORCH.r + 0.001, TORCH.r + 0.001, TORCH.tail[0], TORCH.tail[1], TORCH_TILES.anodized, 48, 1);
  torchPiece(new T.TorusGeometry(0.0055, 0.0013, 8, 24), TORCH_TILES.bezel, { at: [0, -0.004, TORCH.tail[1] + 0.004], rot: [0, Math.PI / 2, 0] });
  const btn = new T.Group();
  // o botão fica onde a polpa do polegar pousa na pegada anatômica (`handGrip.ts`)
  const ba = gripSol.button.angle;
  btn.position.set(Math.cos(ba) * TORCH.r, Math.sin(ba) * TORCH.r, gripSol.button.z);
  btn.rotation.z = ba - Math.PI / 2;
  btn.updateMatrix();
  grip.add(btn);
  torchPiece(cbox(0.013, 0.004, 0.02, 0.0012), TORCH_TILES.anodized, { at: [0, 0.0015, 0] }, TORCH_BODY, btn.matrix);
  const torchMerged = mergePieces(T, torchPieces, false);
  for (const p of torchPieces) p.geo.dispose();
  const torch = new T.Mesh(g(torchMerged.geometry), [torchBody, lens]);
  torch.name = "lanterna-malha";
  torch.receiveShadow = true;
  grip.add(torch);
  meshes.push(torch);
  // a cúpula afunda com o polegar: é a única peça solta da mão
  const dome = new T.Mesh(g(new T.SphereGeometry(0.0055, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2)), rubber);
  dome.position.set(0, 0.0034, 0);
  dome.scale.set(1, 0.55, 1.25);
  dome.receiveShadow = true;
  btn.add(dome);
  meshes.push(dome);

  const flash = new T.SpotLight(protoColor(T, FLASH.color), 0, FLASH.distance, FLASH.angle, FLASH.penumbra, FLASH.decay);
  flash.name = "lanterna";
  flash.position.set(0, 0, TORCH.head[0] - 0.005);
  const flashTarget = new T.Object3D();
  flashTarget.position.set(0, 0, -3);
  grip.add(flash, flashTarget);
  flash.target = flashTarget;
  flash.castShadow = true;
  flash.shadow.mapSize.set(FLASH_SHADOW.mapSize, FLASH_SHADOW.mapSize);
  flash.shadow.bias = FLASH_SHADOW.bias;
  flash.shadow.normalBias = FLASH_SHADOW.normalBias;
  flash.shadow.camera.near = FLASH_SHADOW.near;
  flash.shadow.camera.far = FLASH_SHADOW.far;
  flash.shadow.autoUpdate = false;

  const skinR = createSkinBuilder(T);
  const handR = skinR.bone(grip);
  const skinPiece = (rect: UvRect = SKIN_TILES.skin) => ({ material: SKIN, rect });

  const tips: THREE.Object3D[] = [];
  const tipMark = (parent: THREE.Object3D, x: number, y: number, z: number) => {
    const t = new T.Object3D();
    t.position.set(x, y, z);
    parent.add(t);
    return t;
  };
  type Chain = { joints: THREE.Bone[]; bends: number[] };
  const chains: Chain[] = [];
  /** Ossos de cada dedo da direita (raiz, meio, ponta), para a escultura ler a pose de ligação. */
  const fingerBones: THREE.Bone[][] = [];
  const basis = new T.Matrix4();
  const vec = (q: readonly number[]) => new T.Vector3(q[0], q[1], q[2]);
  FINGERS.forEach((f, fi) => {
    const sol = gripSol.fingers[fi];
    const p0 = sol.phal[0];
    const x = vec(p0.b).sub(vec(p0.a)).normalize();
    const y = vec(p0.dorsal);
    const z = new T.Vector3().crossVectors(x, y).normalize();
    y.crossVectors(z, x).normalize();
    const root = skinR.bone(handR);
    root.position.copy(vec(p0.a));
    root.quaternion.setFromRotationMatrix(basis.makeBasis(x, y, z));
    const bones = [root];
    for (let i = 1; i < f.l.length; i++) {
      const joint = skinR.bone(bones[i - 1]);
      joint.position.set(f.l[i - 1], 0, 0);
      bones.push(joint);
    }
    tips.push(tipMark(bones[2], f.l[2], 0, 0));
    // flexão é giro negativo em z (x vai para a palma); a pose de ligação é a da pegada
    const chain = { joints: bones.slice(1), bends: sol.bends.map((b) => -b) };
    chain.joints.forEach((j, i) => (j.rotation.z = chain.bends[i]));
    chains.push(chain);
    fingerBones.push(bones);
  });

  // polegar: metacarpo do pulso à base, duas falanges deitadas no tubo até o botão
  const thumbBase = vec(gripSol.thumb.mcp);
  const thumbMid = vec(gripSol.thumb.ip);
  const thumbRest = vec(gripSol.thumb.tip);
  const thumbIn = new T.Vector3(Math.cos(ba), Math.sin(ba), 0);
  const tipPos = new T.Vector3();
  const thumbTipAt = (press: number) => tipPos.copy(thumbRest).addScaledVector(thumbIn, -press * 0.002);
  const thumbProxLen = thumbBase.distanceTo(thumbMid);
  const thumbDistLen = thumbMid.distanceTo(thumbTipAt(0));
  const thumbProx = skinR.bone(handR);
  const thumbDist = skinR.bone(handR);
  const thumbJoint = skinR.bone(handR);
  const thumbTip = skinR.bone(handR);
  const thumbNail = skinR.bone(handR);

  // falange do polegar da esquerda ao longo de +z (o `bone` estica só em z), no comprimento de descanso
  const thumbGeo = (len: number, r0: number, r1: number, sides = 6) => {
    const geo = phalanx(T, len, r0, r1, 0.0015 / len, sides);
    geo.rotateY(-Math.PI / 2);
    return geo;
  };

  const target = new T.Vector3();
  const tipDir = new T.Vector3();
  /** Liga dois pontos (no espaço de `frame`) com uma falange de comprimento `rest` ao longo de +z. */
  const boneIn = (m: THREE.Bone, a: THREE.Vector3, b: THREE.Vector3, frame: THREE.Object3D, rest: number) => {
    m.position.copy(a);
    m.scale.set(1, 1, a.distanceTo(b) / rest);
    m.lookAt(target.copy(b).applyMatrix4(frame.matrixWorld));
  };
  const placeThumb = (press: number) => {
    thumbTipAt(press);
    handR.updateWorldMatrix(true, false);
    boneIn(thumbProx, thumbBase, thumbMid, handR, thumbProxLen);
    boneIn(thumbDist, thumbMid, tipPos, handR, thumbDistLen);
    thumbJoint.position.copy(thumbMid);
    thumbTip.position.copy(tipPos);
    // unha no dorso da ponta, voltada para fora do tubo
    tipDir.set(Math.cos(ba), Math.sin(ba), 0);
    thumbNail.position.copy(tipPos).addScaledVector(tipDir, 0.0066);
    thumbNail.rotation.set(0, 0, ba - Math.PI / 2);
    dome.position.y = 0.0034 - press * 0.0015;
  };

  // pulso afilando para o antebraço, punho e manga (atrás, abaixo e à direita, sem encostar na tampa)
  const wrist = skinR.bone();
  wrist.position.copy(vec(gripSol.wrist));
  wrist.lookAt(vec(gripSol.wrist).add(vec(gripSol.forearm)));
  handR.add(wrist);
  const sleevePiece = (rect: UvRect) => ({ material: SLEEVE, rect });
  /**
   * Boca da manga, do pulso até dentro do punho: o tubo aberto deixava ver o fundo por dentro (achado da B2). A borda
   * larga entra no punho em vez de encostar na dele: duas bordas coincidentes abrem fresta com o tremor PSX.
   */
  const sleeveMouth = (rWrist: number, rCuff: number, depth: number) => new T.CylinderGeometry(rCuff, rWrist, depth, 48, 2, true);
  // a mão inteira (palma, dedos, polegar e pulso) é uma malha esculpida só, na pose de ligação da pegada
  placeThumb(0);
  const rightSculpt = sculptRight(T, {
    handR,
    wrist,
    fingers: fingerBones,
    fingerSizes: FINGERS,
    thumb: { cmc: vec(gripSol.thumb.cmc), base: thumbBase, mid: thumbMid, tip: thumbTipAt(0).clone(), button: ba, prox: thumbProx, dist: thumbDist },
    hand: gripSol.hand,
    index: (b) => skinR.index(b),
    carve: TORCH.r + 0.0007,
  });
  const rightPiece = skinR.piece(rightSculpt.geometry, handR, { ...skinPiece(), skin: rightSculpt.skin });
  skinR.piece(sleeveMouth(0.023, 0.046, 0.0135), wrist, { ...sleevePiece(SLEEVE_TILES.cuff), at: [0, 0, 0.0255], rot: [along, 0, 0] });
  skinR.piece(new T.CylinderGeometry(0.0465, 0.048, 0.034, 48, 3, true), wrist, { ...sleevePiece(SLEEVE_TILES.cuff), at: [0, 0, 0.045], rot: [along, 0, 0] });
  skinR.piece(sleeveGeo(T, 0.044, 0.052, 0.32), wrist, { ...sleevePiece(SLEEVE_TILES.sleeve), at: [0, 0, 0.2], rot: [along, 0, 0] });

  /* ------------------------------------------------ mão esquerda (livre, relaxada) */
  const left = new T.Group();
  left.name = "mao-esquerda";
  left.scale.setScalar(HAND_SCALE);
  camera.add(left);
  const skinL = createSkinBuilder(T);
  const handL = skinL.bone(left);
  skinL.piece(sleeveGeo(T, 0.044, 0.052, 0.34), handL, { ...sleevePiece(SLEEVE_TILES.sleeve), at: [0, -0.004, 0.21], rot: [along, 0, 0] });
  skinL.piece(new T.CylinderGeometry(0.0475, 0.048, 0.035, 10, 1, true), handL, { ...sleevePiece(SLEEVE_TILES.cuff), at: [0, -0.004, 0.035], rot: [along, 0, 0] });
  skinL.piece(sleeveMouth(0.0255, 0.047, 0.0135), handL, { ...sleevePiece(SLEEVE_TILES.cuff), at: [0, -0.004, 0.01725], rot: [along, 0, 0] });
  skinL.piece(new T.CylinderGeometry(0.026, 0.03, 0.03, 8, 1, true), handL, { ...skinPiece(), at: [0, -0.002, 0.005], rot: [along, 0, 0] });
  skinL.piece(palmGeo(T, 0.076, 0.03, 0.082, "y"), handL, { ...skinPiece(SKIN_TILES.back), at: [0, 0, -0.035] });
  const leftTips: THREE.Object3D[] = [];
  const leftChains: THREE.Bone[][] = [];
  for (let i = 0; i < 4; i++) {
    const f = FINGERS[i];
    const base = skinL.bone(handL);
    base.position.set((i - 1.5) * -0.0185, 0.002, -0.074);
    const chain: THREE.Bone[] = [base];
    for (let k = 1; k < f.l.length; k++) {
      const joint = skinL.bone(chain[k - 1]);
      joint.position.set(0, 0, -f.l[k - 1] * 0.86);
      chain.push(joint);
    }
    let r: number = f.r0;
    f.l.forEach((l, k) => {
      const len = l * 0.86;
      const bone = chain[k];
      const id = skinL.index(bone);
      const prev = skinL.index(k > 0 ? chain[k - 1] : handL);
      const next = k < f.l.length - 1 ? skinL.index(chain[k + 1]) : null;
      const rEnd = f.r0 + ((f.r1 - f.r0) * (k + 1)) / 3;
      skinL.piece(knob(T, r * 1.05), bone, skinPiece());
      const geo = phalanx(T, len, r, rEnd, 0.06);
      geo.rotateY(Math.PI / 2);
      skinL.piece(geo, bone, { ...skinPiece(), weight: (_x, _y, z) => ringWeight(-z / len, id, prev, next) });
      if (k === 2) {
        skinL.piece(knob(T, rEnd), bone, { ...skinPiece(), at: [0, 0, -len] });
        skinL.piece(nailCap(T, len * 0.27, rEnd * 0.66, 0.0012), bone, { ...skinPiece(SKIN_TILES.nail), at: [0, rEnd * 0.98, -len * 0.7], rot: [0, Math.PI / 2, 0] });
        leftTips.push(tipMark(bone, 0, 0, -len));
      }
      r = rEnd;
    });
    leftChains.push(chain);
  }
  // polegar da esquerda: do lado de dentro (+x), com a base carnuda. `lThumb`/`lThumbTip` são só o esqueleto da pose
  // solta (sem malha); a malha segue três pontos (base, junta, ponta) e, com o celular, a ponta vai até a tecla por
  // IK de dois ossos (as falanges mantêm o comprimento; a junta dobra para fora do teclado).
  const lThumb = new T.Group();
  lThumb.position.set(0.036, -0.004, -0.028);
  lThumb.rotation.y = -0.6;
  handL.add(lThumb);
  skinL.piece(knob(T, 0.012), handL, { ...skinPiece(), at: [0.03, -0.004, -0.018], scale: [1.2, 0.9, 1.6] });
  const lThumbTip = new T.Group();
  lThumbTip.position.set(0, 0, -LTHUMB.proximal);
  lThumb.add(lThumbTip);
  const lMetaLen = lThumb.position.distanceTo(new T.Vector3(THUMB_CMC.x, THUMB_CMC.y, THUMB_CMC.z));
  const lMeta = skinL.bone(handL);
  const lMcp = skinL.bone(handL);
  const lProx = skinL.bone(handL);
  const lDist = skinL.bone(handL);
  const lJoint = skinL.bone(handL);
  const lTip = skinL.bone(handL);
  const lNail = skinL.bone(handL);
  skinL.piece(thumbGeo(lMetaLen, 0.0118, 0.0098), lMeta, skinPiece());
  skinL.piece(knob(T, 0.0099), lMcp, skinPiece());
  // polegar afilado (8 lados: não lê como cunha de perto), ponta mais fina e unha pequena e curva
  skinL.piece(thumbGeo(LTHUMB.proximal, 0.0092, 0.0082, 8), lProx, skinPiece());
  skinL.piece(thumbGeo(LTHUMB.distal, 0.008, 0.0062, 8), lDist, skinPiece());
  skinL.piece(knob(T, 0.0085), lJoint, skinPiece());
  skinL.piece(new T.SphereGeometry(LTHUMB.tip, 7, 4), lTip, skinPiece());
  // o `lNail` tem z para a ponta do polegar
  skinL.piece(nailCap(T, 0.0047, 0.0037, 0.0011), lNail, { ...skinPiece(SKIN_TILES.nail), rot: [0, -Math.PI / 2, 0] });

  // funde as peças com os ossos ainda na pose de ligação (a 1ª pose vem no fim da montagem)
  const skinMats = [skin, sleeve];
  const rightSkinMat = createSkinMaterial(T, kit);
  const rightSkin = skinR.build(right, [rightSkinMat.material, sleeve], "mao-direita-malha");
  const leftSkin = skinL.build(left, skinMats, "mao-esquerda-malha");
  g(rightSkin.mesh.geometry);
  g(leftSkin.mesh.geometry);
  meshes.push(rightSkin.mesh, leftSkin.mesh);
  const rightRange = rightSkin.select([rightPiece]).ranges[0];
  const classRange = (cls: number): SkinSelection => {
    const r = rightSculpt.classes.get(cls) ?? { start: 0, count: 0 };
    return { mesh: rightSkin.mesh, ranges: [{ start: rightRange.start + r.start, count: r.count }] };
  };
  const fingerSelection = classRange(CLS_FINGER);
  const thumbSelection = classRange(CLS_THUMB);
  const tri = { right: rightSkin.triangles(SKIN), left: leftSkin.triangles(SKIN) };
  const LEFT_BENDS = [0.6, 0.9, 0.7] as const;
  /**
   * Segurando o celular: a primeira falange corre rente ao verso, a do meio dobra em ~85° pela borda direita e a
   * ponta volta sobre a frente (o mindinho, mais embaixo, fecha um pouco mais).
   */
  const GRIP_BENDS = [
    [0.06, 1.42, 0.6],
    [0.05, 1.42, 0.6],
    [0.08, 1.45, 0.62],
    [0.2, 1.45, 0.66],
  ] as const;
  /** Segurando, os dedos afinam um pouco (a pegada lia como um bloco de pele). */
  const GRIP_THIN = 0.84;
  let gripMix = 0;
  const curlLeft = (k: number, thumb: number) => {
    for (let c = 0; c < leftChains.length; c++) {
      const chain = leftChains[c];
      for (let i = 0; i < chain.length; i++) chain[i].rotation.x = -(k * LEFT_BENDS[i] * (1 - gripMix) + GRIP_BENDS[c][i] * gripMix);
      const thin = 1 + (GRIP_THIN - 1) * gripMix;
      chain[0].scale.set(thin, thin, 1);
    }
    lThumb.rotation.x = -k * 0.4 + thumb * 0.55;
    lThumb.rotation.z = -thumb * 0.25;
    lThumbTip.rotation.x = -k * 0.5 - thumb * 0.3;
  };

  /* ------------------------------------------------ celular (T11): o aparelho nasce no primeiro `open` */
  let phoneModel: PhoneModel | null = null;
  const phoneMount = new T.Group();
  phoneMount.name = "celular-na-mao";
  const phoneKind: PhoneKind = o.phoneKind ?? "slider";
  const phoneGrip = GRIP_OF[phoneKind];
  phoneMount.position.set(phoneGrip.at.x, phoneGrip.at.y, phoneGrip.at.z);
  phoneMount.quaternion
    .setFromRotationMatrix(new T.Matrix4().makeBasis(new T.Vector3(0, 0, -1), new T.Vector3(1, 0, 0), new T.Vector3(0, -1, 0)))
    // na diagonal da palma (o pé do aparelho vai para o lado do pulso): a palma fica atrás dele, não sobra ao lado
    .multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), phoneGrip.twist));
  // a mão inteira está em escala HAND_SCALE: o aparelho volta ao tamanho real
  phoneMount.scale.setScalar(1 / HAND_SCALE);
  phoneMount.visible = false;
  handL.add(phoneMount);
  const hold = createPhoneHold(T, camera, phoneMount, () => phoneModel, (p) => anim.setPhoneHold(p));
  const ensurePhone = (): PhoneModel => {
    if (phoneModel) return phoneModel;
    phoneModel = createPhoneModel(T, kit, phoneKind);
    phoneMount.add(phoneModel.root);
    hold.fit();
    return phoneModel;
  };

  // polegar esquerdo: esqueleto solto, alvo no aparelho e o ponto em curso (no espaço do aparelho, suavizado)
  const lThumbRest = lThumb.position.clone();
  const lThumbBase = new T.Vector3();
  const lCmc = new T.Vector3(THUMB_CMC.x, THUMB_CMC.y, THUMB_CMC.z);
  const mcpPhone = new T.Vector3();
  const fkMid = new T.Vector3();
  const fkTip = new T.Vector3();
  const fkHint = new T.Vector3();
  const thumbGoal = new T.Vector3();
  const thumbNow = new T.Vector3();
  let thumbFresh = true;
  const ikTip = new T.Vector3();
  const ikHint = new T.Vector3();
  const thumb = createThumbSolver(T);
  const ikMid = thumb.mid;
  const tipNow = thumb.tip;
  const keyN = new T.Vector3();
  const tmp = new T.Vector3();
  const tmp2 = new T.Vector3();
  const nailBasis = new T.Matrix4();
  const placeLeftThumb = (pose: HandsPose, raise: number, dt: number) => {
    gripMix = raise;
    lThumbBase.copy(lThumbRest);
    if (raise > 0) {
      phoneMount.updateMatrix();
      mcpPhone.set(phoneGrip.mcp.x, phoneGrip.mcp.y, phoneGrip.mcp.z).applyMatrix4(phoneMount.matrix);
      lThumbBase.lerp(mcpPhone, raise);
    }
    lThumb.position.copy(lThumbBase);
    lThumb.updateMatrix();
    lThumbTip.updateMatrix();
    fkMid.copy(lThumbTip.position).applyMatrix4(lThumb.matrix);
    fkTip.set(0, 0, -LTHUMB.distal).applyMatrix4(lThumbTip.matrix).applyMatrix4(lThumb.matrix);
    tmp.subVectors(fkTip, lThumbBase).normalize();
    fkHint.subVectors(fkMid, lThumbBase);
    fkHint.addScaledVector(tmp, -fkHint.dot(tmp));
    if (raise > 0 && phoneModel) {
      thumb.target(pose, phoneModel, thumbGoal);
      const k = thumbFresh || dt <= 0 ? 1 : 1 - Math.exp(-dt * 38);
      thumbNow.lerp(thumbGoal, k);
      if (thumbFresh) thumbNow.copy(thumbGoal);
      thumbFresh = false;
      phoneMount.updateMatrix();
      ikTip.copy(thumbNow).applyMatrix4(phoneMount.matrix);
      keyN.set(0, 0, 1).applyQuaternion(phoneMount.quaternion);
      ikTip.lerpVectors(fkTip, ikTip, raise);
      ikHint.copy(fkHint).normalize().lerp(keyN, raise);
      thumb.solve(lThumbBase, ikTip, ikHint);
    } else {
      thumbFresh = true;
      thumb.solve(lThumbBase, fkTip, fkHint);
    }
    handL.updateWorldMatrix(true, false);
    boneIn(lMeta, lCmc, lThumbBase, handL, lMetaLen);
    lMcp.position.copy(lThumbBase);
    boneIn(lProx, lThumbBase, ikMid, handL, LTHUMB.proximal);
    boneIn(lDist, ikMid, tipNow, handL, LTHUMB.distal);
    lJoint.position.copy(ikMid);
    lTip.position.copy(tipNow);
    // unha no dorso da ponta (o lado oposto ao da tecla)
    const z = tmp.subVectors(tipNow, ikMid).normalize();
    const y = tmp2.copy(ikHint.lengthSq() > 0 ? ikHint : fkHint).addScaledVector(z, -(ikHint.lengthSq() > 0 ? ikHint : fkHint).dot(z)).normalize();
    const x = keyN.crossVectors(y, z).normalize();
    lNail.quaternion.setFromRotationMatrix(nailBasis.makeBasis(x, y, z));
    lNail.position.copy(tipNow).addScaledVector(y, LTHUMB.tip * 0.8).addScaledVector(z, -0.0012);
  };

  /* ------------------------------------------------ corpo de sombra */
  const ghost = kit.basic({ colorWrite: false, depthWrite: false });
  const body = new T.Group();
  body.name = "corpo-sombra";
  scene.add(body);
  const caster = (w: number, h: number, d: number, x: number, y: number, z: number, parent: THREE.Object3D = body) => {
    const m = new T.Mesh(g(new T.BoxGeometry(w, h, d)), ghost);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = false;
    parent.add(m);
    return m;
  };
  caster(0.36, 0.56, 0.2, 0, 1.17, 0.14);
  caster(0.16, 0.2, 0.16, 0, 1.56, 0.12);
  for (const x of [-0.225, 0.225]) caster(0.085, 0.5, 0.1, x, 1.15, 0.12);
  const legs: THREE.Group[] = [];
  for (const x of [-0.1, 0.1]) {
    const leg = new T.Group();
    leg.position.set(x, 0.9, 0.08);
    body.add(leg);
    caster(0.13, 0.86, 0.14, 0, -0.43, 0, leg);
    caster(0.11, 0.07, 0.27, 0, -0.865, -0.06, leg);
    legs.push(leg);
  }

  /* ------------------------------------------------ aplicar a pose (sem alocar) */
  let reduced = o.reduced;
  const anim = createHandsAnim({ seed: o.seed, reduced: o.reduced, still: o.still, flashOn: o.flashOn });
  let visible = true;
  let paused = false;
  /** Teclas que chegaram ao fundo no último `update` (o LCD responde nelas). */
  const fired: string[] = [];
  let lastLight = -1;
  /** Lanterna de perto (`HandsUpdate.near`): multiplica a intensidade a cada quadro. */
  let nearFactor = 1;
  let studio: StudioView | null = null;
  let studioScene: { hidden: THREE.Object3D[]; fog: THREE.Scene["fog"]; background: THREE.Scene["background"] } | null = null;
  const STUDIO_ROT: Record<StudioView["angle"], [number, number]> = { front: [0.15, Math.PI], left: [0.1, Math.PI / 2], right: [0.1, -Math.PI / 2], top: [1.25, 0], back: [0.1, 0] };
  /** Estúdio do celular sozinho: três quartos de frente, de trás, de lado, o topo. */
  const PHONE_STUDIO: Record<StudioView["angle"], [number, number]> = { front: [-0.2, 0.38], back: [-0.15, Math.PI + 0.4], left: [-0.1, Math.PI / 2 - 0.25], right: [-0.1, -Math.PI / 2 + 0.25], top: [0.9, 0.3] };
  const qBase = new T.Quaternion();
  const qStudio = new T.Quaternion();
  const STUDIO_GRIP: Record<StudioView["angle"], [number, number]> = { front: [0, 0], left: [0, 0.75], right: [0, -0.75], back: [0.1, Math.PI - 0.5], top: [0.8, 0.2] };
  const eul = new T.Euler();
  const lensOn = protoColor(T, 0xfff4dc);
  const lensOff = protoColor(T, 0x4a4740);
  const apply = (pose: HandsPose, dt = 1 / 60) => {
    const r = pose.right;
    right.position.set(r.x, r.y, r.z);
    right.rotation.set(r.rx, r.ry, r.rz, "XYZ");
    // só afrouxar mexe nas juntas (abre); apertar fica no polegar, para nenhum dedo atravessar o tubo
    const k = 1 + 0.35 * Math.min(0, pose.grip);
    for (let c = 0; c < chains.length; c++) {
      const ch = chains[c];
      for (let i = 0; i < ch.joints.length; i++) ch.joints[i].rotation.z = ch.bends[i] * k;
    }
    placeThumb(Math.max(pose.thumb, 0.3 * Math.max(0, pose.grip)));
    const l = pose.left;
    const raise = phoneModel ? pose.phone.raise : 0;
    left.position.set(l.x, l.y, l.z);
    if (raise > 0) {
      // da pose solta até a de segurar por quatérnio (os ângulos de Euler dariam uma volta torta no caminho)
      const b = pose.leftBase;
      qBase.setFromEuler(eul.set(b.rx, b.ry, b.rz, "XYZ"));
      left.quaternion.slerpQuaternions(qBase, hold.quat, raise);
      // a tampa do flip passa perto do olho no meio do giro: a mão recua e volta (nunca cruza o plano próximo)
      if (phoneKind === "flip") left.position.addScaledVector(hold.dir, LID_CLEARANCE * Math.sin(Math.PI * pose.phone.lid) * raise);
    } else left.rotation.set(l.rx, l.ry, l.rz, "XYZ");
    gripMix = raise;
    curlLeft(l.curl, 0);
    left.visible = l.y > -0.52 || raise > 0;
    if (phoneModel) {
      phoneMount.visible = pose.phone.visible && visible;
      phoneModel.setLid(pose.phone.lid, reduced);
      for (const key of phoneModel.keys) {
        let depth = 0;
        for (let p = 0; p < MAX_PRESSES; p++) if (pose.phone.presses[p].key === key) depth = Math.max(depth, pose.phone.presses[p].depth);
        phoneModel.setKey(key, depth);
      }
      phoneModel.setBacklight(pose.phone.lid >= 0.98);
    }
    placeLeftThumb(pose, raise, dt);
    if (studio) {
      if (studio.hand === "grip") {
        // a mão esquerda segurando o celular, com a pose de segurar de verdade, girada em volta da tela
        const [rx, ry] = STUDIO_GRIP[studio.angle];
        qStudio.setFromEuler(eul.set(rx, ry, 0, "YXZ"));
        left.quaternion.copy(qStudio).multiply(hold.quat);
        left.position.copy(hold.pos).sub(hold.center).applyQuaternion(qStudio).add(tmp.set(0.01, 0.01, -0.36));
        left.visible = true;
        right.visible = false;
      } else if (studio.hand === "phone") {
        const m = ensurePhone();
        if (m.root.parent !== camera) camera.add(m.root);
        const [rx, ry] = PHONE_STUDIO[studio.angle];
        // aberto ele mede ~18 cm: mais longe e centrado na dobradiça
        const open = (studio.lid ?? 0) > 0.5;
        m.root.position.set(0, open ? -0.03 : -0.004, open ? -0.3 : -0.2);
        m.root.rotation.set(rx, ry, 0, "YXZ");
        m.root.visible = true;
        m.setLid(studio.lid ?? 0);
        m.setBacklight(false);
        left.visible = false;
        right.visible = false;
      } else {
        const [rx, ry] = STUDIO_ROT[studio.angle];
        const g2 = studio.hand === "right" ? right : left;
        g2.position.set(0, -0.02, -0.3);
        g2.rotation.set(rx, ry, 0, "YXZ");
        g2.visible = true;
        (studio.hand === "right" ? left : right).visible = false;
      }
    } else {
      right.visible = true;
      if (phoneModel && phoneModel.root.parent !== phoneMount) {
        phoneModel.root.position.set(0, 0, 0);
        phoneModel.root.rotation.set(0, 0, 0);
        phoneMount.add(phoneModel.root);
      }
    }
    flash.intensity = FLASH.intensity * pose.light * nearFactor;
    // a mão vive no escuro: luz de preenchimento morna (o rebote do facho, mais forte com a lanterna acesa)
    const bounce = 0.075 + 0.17 * pose.light * (0.4 + 0.6 * nearFactor);
    rightSkinMat.uniforms.uFill.value.setRGB(bounce, bounce * 0.82, bounce * 0.7);
    if (pose.light !== lastLight) {
      lastLight = pose.light;
      flash.shadow.autoUpdate = pose.light > 0;
      flash.shadow.needsUpdate = pose.light > 0;
      lens.color.copy(pose.light > 0 ? lensOn : lensOff);
    }
  };
  const inp: HandsInput = { moving: false, run: false, crouch: false, panel: false, aiming: false, bob: 0 };
  const fill = (s: Partial<HandsUpdate>) => {
    inp.moving = s.moving ?? false;
    inp.run = s.run ?? false;
    inp.crouch = s.crouch ?? false;
    inp.panel = s.panel ?? false;
    inp.aiming = s.aiming ?? false;
    inp.bob = s.bob ?? 0;
    inp.yawRate = s.yawRate ?? 0;
    inp.pitchRate = s.pitchRate ?? 0;
    return inp;
  };
  apply(anim.step(0, fill({})).pose);

  return {
    flash,
    body,
    toggleFlash: () => anim.toggleFlash(),
    flashOn: () => anim.state().flashOn,
    reach: (seconds) => anim.reach(seconds),
    phone(action) {
      if (action === "open") ensurePhone();
      anim.phone(action);
    },
    press: (key) => anim.press(key),
    keysFired: () => fired,
    setPhoneFrac(f) {
      hold.setFrac(f);
    },
    preparePhone(compile) {
      ensurePhone();
      const was = { left: left.visible, mount: phoneMount.visible };
      left.visible = true;
      phoneMount.visible = true;
      try {
        compile();
      } finally {
        left.visible = was.left;
        phoneMount.visible = was.mount;
      }
    },
    phoneScreen(out) {
      if (!phoneModel || !phoneMount.visible || phoneModel.root.parent !== phoneMount || anim.state().phone !== "holding") return false;
      phoneModel.root.updateWorldMatrix(true, false);
      phoneModel.screenCorners(out);
      for (let i = 0; i < 4; i++) out[i].applyMatrix4(phoneModel.root.matrixWorld);
      return true;
    },
    setReduced(v) {
      reduced = v;
      anim.setReduced(v);
    },
    setVisible(v) {
      visible = v;
      for (const m of meshes) m.visible = v;
    },
    update(dt, s) {
      nearFactor = s.near ?? 1;
      // FOV ou aspecto mudaram (ajustes, janela): a pose de segurar se refaz (só recalcula quando muda)
      if (phoneModel) {
        hold.fit();
        hold.step(dt);
      }
      // fotos: com a animação parada, os passos vêm só do debug (`step`)
      if (paused) return;
      const out = anim.step(dt, fill(s));
      if (o.onClick && out.events.includes("click")) o.onClick();
      fired.length = 0;
      for (const e of out.events) {
        if (!e.startsWith("key:")) continue;
        fired.push(e.slice(4));
        o.onKey?.(e.slice(4));
      }
      apply(out.pose, dt);
      const swing = s.moving && !reduced && !o.still ? Math.sin(s.bob) * (s.run ? 0.5 : 0.32) : 0;
      legs[0].rotation.x = swing;
      legs[1].rotation.x = -swing;
      body.scale.y += ((s.crouch ? 0.64 : 1) - body.scale.y) * Math.min(1, dt * 6);
    },
    state: () => anim.state(),
    debug: {
      setStill: (v) => anim.setStill(v),
      setPaused(v) {
        paused = v;
      },
      forceIdle: (kind) => anim.forceIdle(kind),
      step(seconds, s) {
        fill(s);
        for (let t = 0; t < seconds - 1e-9; t += 1 / 60) {
          if (phoneModel) {
            hold.fit();
            hold.step(1 / 60);
          }
          apply(anim.step(1 / 60, inp).pose);
        }
      },
      view(v) {
        // Estúdio: só a mão sobre fundo liso neutro, sem névoa (a sala não entra na foto de referência: arte e
        // luz da sala podem mudar nas próximas tarefas sem invalidar a referência da mão). As luzes ficam.
        if (v && !studioScene) {
          const hidden: THREE.Object3D[] = [];
          scene.traverse((obj) => {
            if (!(obj as THREE.Mesh).isMesh || !obj.visible) return;
            for (let p: THREE.Object3D | null = obj; p; p = p.parent) if (p === camera || p === body) return;
            obj.visible = false;
            hidden.push(obj);
          });
          studioScene = { hidden, fog: scene.fog, background: scene.background };
          scene.fog = null;
          scene.background = protoColor(T, 0x262626);
        } else if (!v && studioScene) {
          for (const obj of studioScene.hidden) obj.visible = true;
          scene.fog = studioScene.fog;
          scene.background = studioScene.background;
          studioScene = null;
        }
        studio = v;
        apply(anim.step(0, inp).pose, 0);
        if (!v) for (const m of meshes) m.visible = visible;
      },
      phone: () => {
        if (!phoneModel) return null;
        handL.updateWorldMatrix(true, false);
        return {
          model: phoneModel,
          thumbTip: lTip.getWorldPosition(new T.Vector3()),
          thumbBones: { proximal: lThumbBase.distanceTo(ikMid), distal: ikMid.distanceTo(tipNow) },
        };
      },
      rig: () => ({ grip, tubeR: TORCH.r, fingers: fingerSelection, thumbTip, thumb: thumbSelection, button: dome, flash, headFront: TORCH.head[0], triangles: { ...tri }, tips: [...tips, thumbTip, ...leftTips, lTip] }),
    },
    dispose() {
      right.removeFromParent();
      left.removeFromParent();
      body.removeFromParent();
      flash.dispose();
      rightSkinMat.material.dispose();
      rightSkin.mesh.skeleton.dispose();
      leftSkin.mesh.skeleton.dispose();
      phoneModel?.dispose();
      phoneModel = null;
      for (const geo of geometries) geo.dispose();
      geometries.length = 0;
    },
  };
}
