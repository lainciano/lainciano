import * as THREE from "three";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import { mulberry } from "./paint";

/**
 * O piso molhado da prova B (`antessala-hd/scene.js:482`, máscara em `textures2.js` `floorMask`): um `Reflector` em
 * meia tela somado por cima do piso, quebrado por uma máscara pintada em código. O canal R é a poça (espelho quase
 * limpo), o G é o granilite polido pelos passos (brilho espalhado); o resto só devolve um resto de reflexo rasante.
 * O nível escolhe o tamanho do alvo (`LEVELS[*].mirror`); no baixo não existe.
 */

export type FloorRect = { minX: number; maxX: number; minZ: number; maxZ: number };
/** Caminho de quem passa: de `from` a `to` (x, z), largura em metros, força 0–1. */
export type FloorWalk = { from: readonly [number, number]; to: readonly [number, number]; width: number; strength: number };
/** Poça: centro (x, z), raios em metros, força 0–1. Cada uma ganha respingos em volta. */
export type FloorPuddle = { x: number; z: number; rx: number; ry: number; a: number };
/** Sujeira em linha (rodapé do balcão etc.): de `from` a `to`, `n` manchas de largura `w` px e força `k`. */
export type FloorGrimeLine = { from: readonly [number, number]; to: readonly [number, number]; n: number; w: number; k: number };
export type WetFloorSpec = {
  rect: FloorRect;
  walks: readonly FloorWalk[];
  puddles: readonly FloorPuddle[];
  seed: number;
  /** Sujeira extra além dos rodapés do retângulo e da borda das 3 primeiras poças (a volta do balcão na prova). */
  grime?: readonly FloorGrimeLine[];
};

/** Pixels da máscara por metro (a prova usa 100). */
const PX_PER_M = 100;

export function mirrorSize(width: number): { width: number; height: number } | null {
  if (!(width > 0)) return null;
  return { width, height: Math.round((width * 9) / 16) };
}

/** UV da máscara para um ponto do piso: x cresce para a direita, z para baixo na imagem (v = 1 no norte). */
export function maskUv(spec: Pick<WetFloorSpec, "rect">, x: number, z: number): [number, number] {
  const { minX, maxX, minZ, maxZ } = spec.rect;
  return [(x - minX) / (maxX - minX), 1 - (z - minZ) / (maxZ - minZ)];
}

const blob = (g: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, color: string, a: number) => {
  g.save();
  g.translate(x, y);
  g.scale(Math.max(rx, 0.01), Math.max(ry, 0.01));
  const grd = g.createRadialGradient(0, 0, 0, 0, 0, 1);
  grd.addColorStop(0, `rgba(${color},${a})`);
  grd.addColorStop(0.65, `rgba(${color},${a * 0.8})`);
  grd.addColorStop(1, `rgba(${color},0)`);
  g.fillStyle = grd;
  g.fillRect(-1, -1, 2, 2);
  g.restore();
};

/** A máscara da prova, com as poças e os caminhos da sala (R = poça, G = polido). */
export function paintFloorMask(spec: WetFloorSpec): HTMLCanvasElement {
  const { minX, maxX, minZ, maxZ } = spec.rect;
  const w = Math.round((maxX - minX) * PX_PER_M);
  const h = Math.round((maxZ - minZ) * PX_PER_M);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  g.fillStyle = "#000";
  g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = "lighter";
  const r = mulberry(spec.seed);
  const px = (x: number, z: number): [number, number] => [(x - minX) * PX_PER_M, (z - minZ) * PX_PER_M];
  for (const k of spec.walks) {
    const wd = k.width * PX_PER_M;
    for (let i = 0; i < 90; i++) {
      const t = i / 89;
      const [x, y] = px(k.from[0] + (k.to[0] - k.from[0]) * t + (r() - 0.5) * 0.18, k.from[1] + (k.to[1] - k.from[1]) * t + (r() - 0.5) * 0.14);
      blob(g, x, y, wd * (0.7 + r() * 0.6), wd * 0.6, "0,255,0", k.strength);
    }
  }
  for (const p of spec.puddles) {
    const [u, v] = px(p.x, p.z);
    const rx = p.rx * PX_PER_M;
    const ry = p.ry * PX_PER_M;
    blob(g, u, v, rx, ry, "255,0,0", p.a);
    for (let i = 0; i < 9; i++) blob(g, u + (r() - 0.5) * rx * 1.9, v + (r() - 0.5) * ry * 1.9, 4 + r() * 12, 3 + r() * 8, "255,0,0", p.a * 0.7);
  }
  return c;
}

/** Pixels da sujeira por metro (a prova usa 200). */
const GRIME_PX = 200;

/**
 * A sujeira da prova (`textures2.js` `floorGrime`): cantos e rodapés sujos, a volta do balcão e um halo escuro (6,8,10 a 0,42)
 * sob as primeiras poças, para a água escurecer o piso em vez de clareá-lo. Pintura pura, mesmo retângulo do piso.
 */
export function paintFloorGrime(spec: WetFloorSpec): HTMLCanvasElement {
  const { minX, maxX, minZ, maxZ } = spec.rect;
  const w = Math.round((maxX - minX) * GRIME_PX);
  const h = Math.round((maxZ - minZ) * GRIME_PX);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  const r = mulberry(spec.seed + 404);
  const px = (x: number, z: number): [number, number] => [(x - minX) * GRIME_PX, (z - minZ) * GRIME_PX];
  const along = (a: readonly [number, number], b: readonly [number, number], n: number, wd: number, k: number) => {
    for (let i = 0; i < n; i++) {
      const t = r();
      const [x, y] = px(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t);
      blob(g, x + (r() - 0.5) * wd, y + (r() - 0.5) * wd, 6 + r() * wd, 4 + r() * wd * 0.7, "14,10,6", k * r());
    }
  };
  along([minX, minZ], [maxX, minZ], 130, 28, 0.5);
  along([minX, maxZ], [maxX, maxZ], 110, 26, 0.45);
  along([minX, minZ], [minX, maxZ], 160, 30, 0.5);
  along([maxX, minZ], [maxX, maxZ], 160, 30, 0.5);
  for (const l of spec.grime ?? []) along(l.from, l.to, l.n, l.w, l.k);
  for (const [x, z] of [[minX, minZ], [maxX, minZ], [minX, maxZ], [maxX, maxZ]] as const) along([x, z], [x, z], 36, 90, 0.55);
  // o halo escuro sob as poças maiores (a prova usa as três primeiras)
  for (const p of spec.puddles.slice(0, 3)) {
    const [u, v] = px(p.x, p.z);
    blob(g, u, v, p.rx * GRIME_PX * 1.12, p.ry * GRIME_PX * 1.12, "6,8,10", 0.6);
  }
  // pontinhos de poeira e de lasca junto da parede oeste e norte
  for (let i = 0; i < 300; i++) {
    const side = (r() * 2) | 0;
    const [x, y] = side === 0 ? px(minX + r() * 0.14, minZ + r() * (maxZ - minZ)) : px(minX + r() * (maxX - minX), minZ + r() * 0.1);
    g.fillStyle = `rgba(${r() < 0.3 ? "170,150,120" : "20,14,8"},${0.25 + r() * 0.45})`;
    g.fillRect(x, y, 1 + r() * 3, 1 + r() * 2);
  }
  return c;
}

const VERT = /* glsl */ `uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 w;
void main(){ vUv = textureMatrix * vec4(position, 1.); w = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;

const frag = (rect: FloorRect) => /* glsl */ `uniform sampler2D tDiffuse, mask; uniform float strength; varying vec4 vUv; varying vec3 w;
float h(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
void main(){
  vec2 m = texture2D(mask, vec2((w.x - ${rect.minX.toFixed(3)}) / ${(rect.maxX - rect.minX).toFixed(3)}, 1. - (w.z - ${rect.minZ.toFixed(3)}) / ${(rect.maxZ - rect.minZ).toFixed(3)})).rg;
  float wet = smoothstep(.34, .52, m.r - (n(w.xz * 23.) * .45 + n(w.xz * 71.) * .2) * .45 + .12);
  float polish = clamp(m.g * 1.3, 0., 1.) * (.7 + n(w.xz * 9.) * .6);
  vec2 warp = vec2(n(w.xz * 7.) - .5, n(w.xz * 7. + 31.) - .5) * mix(.012, .002, wet) + vec2(n(w.xz * vec2(60., 9.)) - .5, 0.) * .003 * (1. - wet);
  vec2 uv = vUv.xy / vUv.w + warp;
  float spread = mix(mix(.02, .0085, polish), .0016, wet);
  vec3 s = vec3(0.); float turn = h(gl_FragCoord.xy) * 6.283;
  for (int i = 0; i < 20; i++) { float f = float(i); float a = f * 2.39996 + turn; float rr = sqrt((f + .5) / 20.);
    s += min(texture2D(tDiffuse, uv + vec2(cos(a), sin(a) * mix(3.4, 1.6, wet)) * rr * spread).rgb, vec3(4.)); }
  float g = pow(1. - clamp(normalize(cameraPosition - w).y, 0., 1.), 4.);
  gl_FragColor = vec4(s / 20. * mix(.035 + .38 * g + polish * (.06 + .34 * g), .3 + .9 * g, wet) * strength, 1.); }`;

export type WetFloor = { mesh: THREE.Object3D; dispose(): void };

/** O espelho do piso, já deitado e somado por cima (sem escrever profundidade). `y` é a altura do piso. */
export function buildWetFloor(spec: WetFloorSpec, size: { width: number; height: number }, y = 0): WetFloor {
  const { minX, maxX, minZ, maxZ } = spec.rect;
  const geo = new THREE.PlaneGeometry(maxX - minX, maxZ - minZ);
  const maskTex = new THREE.CanvasTexture(paintFloorMask(spec));
  maskTex.colorSpace = THREE.NoColorSpace;
  const mirror = new Reflector(geo, {
    textureWidth: size.width,
    textureHeight: size.height,
    clipBias: 0.002,
    multisample: 0,
    shader: {
      name: "piso-molhado",
      uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, mask: { value: maskTex }, strength: { value: 1 } },
      vertexShader: VERT,
      fragmentShader: frag(spec.rect),
    },
  });
  const mat = mirror.material as THREE.ShaderMaterial;
  mat.uniforms.mask.value = maskTex;
  mat.transparent = true;
  mat.blending = THREE.AdditiveBlending;
  mat.depthWrite = false;
  mirror.rotation.x = -Math.PI / 2;
  mirror.position.set((minX + maxX) / 2, y + 0.0014, (minZ + maxZ) / 2);
  mirror.renderOrder = 2;
  mirror.name = "piso-molhado";
  mirror.userData.dynamic = true;
  // a sujeira por baixo do espelho (renderOrder 1, `scene.js:481`): escurece o piso onde há poça
  const grimeTex = new THREE.CanvasTexture(paintFloorGrime(spec));
  grimeTex.colorSpace = THREE.SRGBColorSpace;
  const grimeGeo = new THREE.PlaneGeometry(maxX - minX, maxZ - minZ);
  const grimeMat = new THREE.MeshBasicMaterial({ map: grimeTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const grime = new THREE.Mesh(grimeGeo, grimeMat);
  grime.rotation.x = -Math.PI / 2;
  grime.position.set((minX + maxX) / 2, y + 0.0006, (minZ + maxZ) / 2);
  grime.renderOrder = 1;
  grime.name = "piso-sujeira";
  grime.userData.dynamic = true;
  const group = new THREE.Group();
  group.name = "piso-molhado-grupo";
  group.add(grime, mirror);
  return {
    mesh: group,
    dispose() {
      group.removeFromParent();
      mirror.dispose();
      geo.dispose();
      maskTex.dispose();
      grimeGeo.dispose();
      grimeMat.dispose();
      grimeTex.dispose();
    },
  };
}
