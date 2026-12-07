import type * as THREE from "three";
import type { ActApi, Doc } from "../layers/types";

/**
 * Leitura em zoom para todo texto (decisão do dono, 06/12): o papel, a tela ou a plaqueta se lê NO objeto. A câmera vai à
 * face com texto (painel de foco com olhar e roda, `interaction/focusPanel.ts`), a face ganha uma folha fina pintada pelo
 * mesmo `paintPaper` do leitor (mesmo papel, mesma letra, mesma semente) e o R abre a versão em texto. O E só age quando o
 * papel tem o que fazer (assinar, lembrar). Spec: `docs/superpowers/specs/2026-12-06-leitura-em-zoom-design.md`.
 */

export type Vec3 = [number, number, number];

/** A face com texto (pura): o eixo mais fino da caixa do objeto, virada para o olho (tudo em coordenadas do objeto). */
export function pageFace(size: Vec3, center: Vec3, eye: Vec3): { axis: 0 | 1 | 2; sign: 1 | -1 } {
  let axis: 0 | 1 | 2 = 0;
  if (size[1] < size[axis]) axis = 1;
  if (size[2] < size[axis]) axis = 2;
  return { axis, sign: eye[axis] >= center[axis] ? 1 : -1 };
}

/** O retângulo de proporção `aspect` (largura/altura) que cabe em `w × h` com folga `pad` (puro). */
export function fitPage(w: number, h: number, aspect: number, pad = 0.92): { w: number; h: number } {
  const W = w * pad;
  const H = h * pad;
  return W / H > aspect ? { w: H * aspect, h: H } : { w: W, h: W / aspect };
}

/** Distância do olho à página no close (pura): perto o bastante para a letra, longe o bastante para caber. */
export function readDistance(maxDim: number): number {
  return Math.min(0.42, Math.max(0.14, maxDim * 1.15));
}

/** O papel no mundo reflete menos que branco (a lâmpada do balcão satura o branco) e a tinta é quase preta. */
const SHEET_ALBEDO = 0xa49d90;
const SHEET_INK = "#1a120c";

/** Proporção típica da folha do `paintPaper` (760 px de largura, altura pelo texto). */
export const SHEET_ASPECT = 0.76;

/**
 * Distância para a folha `w × h` (m) encher ~90% da tela (pura): a altura pede `h/2 ÷ tan(fov/2)`, a largura o mesmo pela
 * proporção da tela. Com piso de 9 cm (a lente não chega mais perto que isso).
 */
export function sheetDistance(w: number, h: number, fovDeg: number, screenAspect: number): number {
  const t = Math.tan((fovDeg * Math.PI) / 360);
  return Math.max(0.09, Math.max(h / 2 / t, w / 2 / (t * screenAspect)) / 0.9);
}

/** `exposure`: o papel claro sob a lâmpada do balcão estourava em 0,7 (06/12, depois das luzes reais do M3): 0,5. */
export const CLOSE = { lift: 0.34, back: 0.13, exposure: 0.5 } as const;

/** Pose da câmera para ler de perto: acima do centro da página, um pouco para o lado de quem olha. Pura. */
export function closePose(center: { x: number; y: number; z: number }, eye: { x: number; z: number }, lift: number = CLOSE.lift, back: number = CLOSE.back): { position: Vec3; target: Vec3; exposure: number } {
  const dx = eye.x - center.x;
  const dz = eye.z - center.z;
  const l = Math.hypot(dx, dz) || 1;
  return { position: [center.x + (dx / l) * back, center.y + lift, center.z + (dz / l) * back], target: [center.x, center.y, center.z], exposure: CLOSE.exposure };
}

type Sheet = { mesh: THREE.Mesh; text: string; normal: THREE.Vector3; size: { w: number; h: number } };
const sheets = new WeakMap<THREE.Object3D, Sheet>();

/** Caixa do objeto no espaço dele (não a caixa do mundo, que cresce com o giro), sem as folhas já pintadas. */
function localBox(T: typeof THREE, root: THREE.Object3D): THREE.Box3 {
  root.updateWorldMatrix(true, true);
  const inv = new T.Matrix4().copy(root.matrixWorld).invert();
  const out = new T.Box3();
  const b = new T.Box3();
  const m = new T.Matrix4();
  root.traverse((n) => {
    const mesh = n as THREE.Mesh;
    if (!mesh.isMesh || mesh.userData.readSheet || !mesh.geometry) return;
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    const gb = mesh.geometry.boundingBox;
    if (!gb) return;
    b.copy(gb).applyMatrix4(m.multiplyMatrices(inv, mesh.matrixWorld));
    out.union(b);
  });
  return out;
}

/** A normal de uma malha plana (todas as normais iguais), no espaço dela; `null` se não é plana. */
function flatNormal(T: typeof THREE, root: THREE.Object3D): THREE.Vector3 | null {
  const mesh = root as THREE.Mesh;
  const nor = mesh.isMesh ? mesh.geometry?.getAttribute("normal") : undefined;
  if (!nor || nor.count === 0) return null;
  const n0 = new T.Vector3().fromBufferAttribute(nor, 0);
  const v = new T.Vector3();
  for (let i = 1; i < nor.count; i++) if (v.fromBufferAttribute(nor, i).dot(n0) < 0.999) return null;
  return n0.normalize();
}

/** Extensão de uma malha plana ao longo de uma direção (no espaço dela). */
function flatSpan(mesh: THREE.Mesh) {
  const pos = mesh.geometry.getAttribute("position");
  return (d: THREE.Vector3) => {
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      const s = pos.getX(i) * d.x + pos.getY(i) * d.y + pos.getZ(i) * d.z;
      if (s < lo) lo = s;
      if (s > hi) hi = s;
    }
    return hi - lo;
  };
}

/**
 * A folha pintada na face do objeto (uma por objeto; repinta se o texto mudou). Devolve a malha (para a luz do close) e a
 * normal da face no mundo. Sem `document` (testes) não pinta e devolve `null`.
 */
export function pageSheet(T: typeof THREE, root: THREE.Object3D, doc: Doc, eyeWorld: THREE.Vector3): Sheet | null {
  if (typeof document === "undefined") return null;
  const old = sheets.get(root);
  if (old && old.text === doc.text) return old;
  const box = localBox(T, root);
  if (box.isEmpty()) return null;
  const size = box.getSize(new T.Vector3());
  const center = box.getCenter(new T.Vector3());
  const eye = root.worldToLocal(eyeWorld.clone());
  // papel plano (um plano, mesmo inclinado: o cartão da impressora) usa a normal dele; o resto, a face mais fina da caixa
  const flat = flatNormal(T, root);
  let n: THREE.Vector3;
  let lift: number;
  if (flat) {
    n = flat.dot(eye.clone().sub(center)) >= 0 ? flat : flat.negate();
    lift = 0.0012;
  } else {
    const face = pageFace([size.x, size.y, size.z], [center.x, center.y, center.z], [eye.x, eye.y, eye.z]);
    n = new T.Vector3().setComponent(face.axis, face.sign);
    lift = size.getComponent(face.axis) / 2 + 0.0012;
  }
  // o plano nasce olhando +Z com o alto em +Y: gira até a normal da face
  const q = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 0, 1), n);
  // o alto do texto: no papel deitado, para longe de quem lê; em pé, para o alto do mundo
  const upWorld = new T.Vector3(0, 1, 0);
  const rootQ = root.getWorldQuaternion(new T.Quaternion());
  const nWorld = n.clone().applyQuaternion(rootQ);
  let want: THREE.Vector3;
  if (Math.abs(nWorld.y) > 0.7) want = center.clone().sub(eye).projectOnPlane(n);
  else want = upWorld.clone().applyQuaternion(rootQ.clone().invert()).projectOnPlane(n);
  if (want.lengthSq() < 1e-8) want = new T.Vector3(0, 1, 0).applyQuaternion(q);
  want.normalize();
  const cur = new T.Vector3(0, 1, 0).applyQuaternion(q);
  const angle = Math.atan2(new T.Vector3().crossVectors(cur, want).dot(n), cur.dot(want));
  q.premultiply(new T.Quaternion().setFromAxisAngle(n, angle));
  const right = new T.Vector3(1, 0, 0).applyQuaternion(q);
  const up = new T.Vector3(0, 1, 0).applyQuaternion(q);
  const span = flat ? flatSpan(root as THREE.Mesh) : (v: THREE.Vector3) => Math.abs(v.x) * size.x + Math.abs(v.y) * size.y + Math.abs(v.z) * size.z;

  const canvas = old ? (old.mesh.userData.canvas as HTMLCanvasElement) : document.createElement("canvas");
  const tex = old ? (old.mesh.material as THREE.MeshStandardMaterial).map! : new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 8;
  // um brilho leve da própria folha (a letra segue legível no canto escuro, sem lavar o papel no canto claro)
  const mat = old ? (old.mesh.material as THREE.MeshStandardMaterial) : new T.MeshStandardMaterial({ map: tex, color: SHEET_ALBEDO, emissiveMap: tex, emissive: 0x141210, roughness: 0.92, metalness: 0, transparent: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const mesh = old?.mesh ?? new T.Mesh(new T.PlaneGeometry(1, 1), mat);
  mesh.userData.readSheet = true;
  mesh.userData.canvas = canvas;
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.quaternion.copy(q);
  mesh.position.copy(center).addScaledVector(n, lift);
  mesh.visible = false;
  if (!old) root.add(mesh);
  const sheet: Sheet = { mesh, text: doc.text, normal: nWorld, size: fitPage(span(right), span(up), SHEET_ASPECT) };
  // a escala do mundo (o objeto pode estar escalado): a distância da câmera é em metros
  const ws = root.getWorldScale(new T.Vector3());
  sheet.size = { w: sheet.size.w * Math.abs(right.clone().multiply(ws).length()), h: sheet.size.h * Math.abs(up.clone().multiply(ws).length()) };
  sheets.set(root, sheet);
  void import("../render/paper")
    // no mundo, tinta mais escura que no leitor: sob a lâmpada o papel clareia e a letra clara some
    .then(({ paintPaper }) => paintPaper(canvas, { ...doc, look: { ...doc.look, ink: doc.look?.ink ?? SHEET_INK } }))
    .then(() => {
      if (sheets.get(root) !== sheet || !canvas.width || !canvas.height) return;
      const fit = fitPage(span(right), span(up), canvas.width / canvas.height);
      mesh.scale.set(fit.w, fit.h, 1);
      tex.needsUpdate = true;
      mesh.visible = true;
    })
    .catch(() => undefined);
  return sheet;
}

export type ReadCloseOpts = {
  id: string;
  root: THREE.Object3D;
  fill?: THREE.Object3D[];
  label: string;
  lift?: number;
  back?: number;
  doc: () => Doc;
  /** `false`: o objeto já mostra o texto na própria textura (o livro de hóspedes repinta a página dele, a tela da reserva). */
  paint?: boolean;
  /** A peça onde a folha é pintada, quando não é o objeto inteiro (a página do livro de rondas, sem a caneta por cima). */
  surface?: THREE.Object3D;
};

/**
 * Leitura em close: a câmera vai à face com texto, o olhar passeia com o mouse e a roda aproxima; R abre a versão em texto
 * e E só age quando o papel tem o que fazer. Sem painel de foco (testes), abre o leitor direto.
 */
export function readClose(api: Pick<ActApi, "focus" | "read" | "noteRead">, T: typeof THREE, camera: THREE.Camera, o: ReadCloseOpts) {
  const doc = o.doc();
  if (!api.focus) return api.read(doc);
  api.noteRead?.(doc);
  o.root.updateWorldMatrix(true, true);
  const eye = camera.getWorldPosition(new T.Vector3());
  const sheet = o.paint === false ? null : pageSheet(T, o.surface ?? o.root, doc, eye);
  const box = new T.Box3().setFromObject(o.root);
  // o olho mira o centro da folha (a página do livro de rondas não é o centro do livro com a caneta)
  if (sheet) sheet.mesh.updateWorldMatrix(true, false);
  const c = sheet ? sheet.mesh.getWorldPosition(new T.Vector3()) : box.getCenter(new T.Vector3());
  const size = box.getSize(new T.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z);
  const n = sheet?.normal ?? new T.Vector3(0, 1, 0);
  // com folha pintada, a distância vem do tamanho dela e da lente (a letra enche a tela); sem, do tamanho do objeto
  const cam = camera as THREE.PerspectiveCamera;
  const dist = sheet ? sheetDistance(sheet.size.w, sheet.size.h, cam.fov ?? 60, cam.aspect ?? 16 / 9) : readDistance(maxDim);
  let pose: { position: Vec3; target: Vec3; exposure: number };
  if (Math.abs(n.y) > 0.7) {
    const d = o.lift ?? dist;
    // quase de cima, um pouco recuado para o lado de quem olha (a página não fica de chapa)
    pose = closePose(c, eye, d * 0.96, o.back ?? d * 0.28);
  } else {
    const d = o.lift ?? dist;
    pose = { position: [c.x + n.x * d, c.y + n.y * d + 0.01, c.z + n.z * d], target: [c.x, c.y, c.z], exposure: CLOSE.exposure };
  }
  const doing = !!doc.form || (doc.actions?.length ?? 0) > 0;
  api.focus({
    id: `ler-${o.id}`,
    pose,
    pieces: [{ id: "pagina", root: o.root, label: o.label, tap: doing }],
    start: "pagina",
    // sem luz extra no objeto (o close lavava o papel e o balcão); a folha tem brilho próprio, o livro passa o dele
    fill: o.fill ?? [],
    read: { pan: Math.min(0.14, Math.max(0.03, maxDim * 0.4)), zoom: 0.55 },
    act: () => {
      if (doing) api.read(o.doc());
    },
    text: () => api.read(o.doc(), { clean: true }),
    announce: () => o.label,
  });
}
