import type * as THREE from "three";
import type { HdKit } from "../../../../render/hdKit";
import { attachPatch } from "../../../../render/surface";

/**
 * Pelo do Vigia sem cartões (F4, 06/12): o corpo é uma malha lisa e o pelo vira luz. No shader, fios finos e mechas
 * deitados na direção do atributo `aFur` (o osso, para trás e para baixo), como relevo por derivadas da tela; o
 * comprimento (`aFur.w`) aprofunda as mechas no peito, nas coxas e no rabo e some na trufa. O brilho de veludo
 * (`sheen`) faz a borda do pelo clarear contra a luz, como pelo preto de verdade; o fio some quando fica menor que
 * o pixel (sem cintilar de longe).
 */

const VERTEX_PARS = /* glsl */ `
attribute vec4 aFur;
varying vec4 vFur;
varying vec3 vFurPos;
`;
const VERTEX_MAIN = /* glsl */ `
vFur = aFur;
vFurPos = position;
`;
const FRAGMENT_PARS = /* glsl */ `
varying vec4 vFur;
varying vec3 vFurPos;
float furHash(vec2 p) {
  p = fract(p * vec2(0.1031, 0.1030));
  p += dot(p, p.yx + 33.33);
  return fract((p.x + p.y) * p.x);
}
float furNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(furHash(i), furHash(i + vec2(1, 0)), f.x), mix(furHash(i + vec2(0, 1)), furHash(i + vec2(1, 1)), f.x), f.y);
}
/** Altura do pelo: fios (~0,7 mm de largura, ~1 cm de comprimento) e mechas (~6 mm), na direção do pelo. */
float furHeight(vec3 p, vec3 dir, float len) {
  // textura igual em toda direção (os fios por direção davam listras onde a direção vira; os fios são das cascas)
  float px = length(fwidth(p));
  float fine = furNoise(p.xy * 900.0 + p.z * 517.0);
  float lock = furNoise(p.zy * 140.0 + p.x * 83.0);
  float fadeF = 1.0 - smoothstep(0.0004, 0.0012, px);
  float fadeL = 1.0 - smoothstep(0.003, 0.008, px);
  return (fine - 0.5) * 0.00018 * fadeF * (0.4 + len) + (lock - 0.5) * 0.0006 * fadeL * (0.3 + len);
}
`;
const FRAGMENT_NORMAL = /* glsl */ `
if (vFur.w > 0.0) {
  float h = furHeight(vFurPos, normalize(vFur.xyz), vFur.w);
  // em milímetros: em metros o determinante some (subfluxo) e a normal vira NaN (clarão no bloom)
  vec3 dpx = dFdx(-vViewPosition) * 1000.0;
  vec3 dpy = dFdy(-vViewPosition) * 1000.0;
  // salto limitado: onde a direção do pelo vira dentro do triângulo, a derivada estoura (linha serrilhada)
  float dhx = clamp(dFdx(h) * 1000.0, -0.25, 0.25);
  float dhy = clamp(dFdy(h) * 1000.0, -0.25, 0.25);
  vec3 r1 = cross(dpy, normal);
  vec3 r2 = cross(normal, dpx);
  float det = dot(dpx, r1);
  vec3 grad = sign(det) * (dhx * r1 + dhy * r2);
  vec3 bent = abs(det) * normal - grad;
  if (dot(bent, bent) > 1e-12) normal = normalize(bent);
}
`;
const FRAGMENT_ROUGH = /* glsl */ `
roughnessFactor = mix(0.42, roughnessFactor, smoothstep(0.0, 0.12, vFur.w));
`;

/** Contorno de luar na borda do pelo (pelo preto à noite só se lê pela borda clara contra o fundo). */
const FRAGMENT_RIM = /* glsl */ `
{
  float rim = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 4.0);
  reflectedLight.indirectDiffuse += vec3(0.012, 0.015, 0.022) * rim;
}
`;

const insert = (src: string, anchor: string, text: string) => {
  const at = src.indexOf(anchor);
  if (at < 0) throw new Error(`pelo: âncora "${anchor}" ausente no shader do three`);
  return src.slice(0, at + anchor.length) + "\n" + text + src.slice(at + anchor.length);
};

export function patchFurShader(shader: { vertexShader: string; fragmentShader: string }): void {
  shader.vertexShader = insert(shader.vertexShader, "#include <common>", VERTEX_PARS);
  shader.vertexShader = insert(shader.vertexShader, "#include <begin_vertex>", VERTEX_MAIN);
  shader.fragmentShader = insert(shader.fragmentShader, "#include <common>", FRAGMENT_PARS);
  shader.fragmentShader = insert(shader.fragmentShader, "#include <roughnessmap_fragment>", FRAGMENT_ROUGH);
  shader.fragmentShader = insert(shader.fragmentShader, "#include <normal_fragment_maps>", FRAGMENT_NORMAL);
  shader.fragmentShader = insert(shader.fragmentShader, "#include <lights_fragment_end>", FRAGMENT_RIM);
}

export function createFurMaterial(T: typeof THREE, kit: HdKit): THREE.MeshPhysicalMaterial {
  const m = new T.MeshPhysicalMaterial({
    vertexColors: true,
    roughness: 0.8,
    metalness: 0,
    // sem brilho de veludo: nas dobras da pele (coxa do sentado) ele virava mancha clara; o pelo das cascas faz a borda
    specularIntensity: 0.15,
  });
  m.name = "vigia:pelo";
  attachPatch(m, kit.light, { lit: true, baked: false });
  const before = m.onBeforeCompile.bind(m);
  const key = m.customProgramCacheKey();
  m.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer);
    patchFurShader(shader);
  };
  m.customProgramCacheKey = () => `${key}|pelo4`;
  return m;
}

/* ------------------------------------------------------------------ cascas de pelo */

const SHELL_VERTEX_PARS = /* glsl */ `
attribute vec4 aFur;
attribute float aShell;
attribute vec4 aLock;
attribute vec3 aTan;
uniform float uFurLen;
varying float vShell;
varying vec3 vRoot;
varying float vLen;
varying vec3 vComb;
varying vec4 vLock;
varying vec3 vTanV;
`;
const SHELL_VERTEX_MAIN = /* glsl */ `
vShell = aShell;
vRoot = position;
vLen = aFur.w;
vComb = aFur.xyz;
vLock = aLock;
{
  // a direção do fio na vista (para o brilho de cabelo): a mesma matriz de pele da normal
  vec3 tg = aTan;
  #ifdef USE_SKINNING
  tg = (skinMatrix * vec4(tg, 0.0)).xyz;
  #endif
  vTanV = normalize(normalMatrix * tg + 1e-6);
}
if (aLock.w < 0.5) {
  // subpelo (as cascas): curto e fofo, por baixo das mechas; levanta pela normal e deita um pouco no sentido do pelo
  float len = min(aFur.w, 0.45) * uFurLen;
  vec3 n = normalize(objectNormal);
  float s = aShell;
  transformed += n * s * 0.75 * len + aFur.xyz * s * s * len * 0.5 + vec3(0.0, -1.0, 0.0) * s * s * len * 0.15;
}
`;
const SHELL_FRAGMENT_PARS = /* glsl */ `
varying float vShell;
varying vec3 vRoot;
varying float vLen;
varying vec3 vComb;
varying vec4 vLock;
varying vec3 vTanV;
uniform sampler2D uPelo;
float shellHash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
`;
const SHELL_FRAGMENT_COLOR = /* glsl */ `
if (vLock.w > 0.5) {
  // MECHA: os fios vêm da folha pelo-mechas.png (fios de cabelo renderizados, CC0, ver src/game/CREDITS.md): a
  // transparência é o fio; com MSAA o alfa vira cobertura (borda suave, sem spray) e o mipmap faz a média de longe
  float u = vLock.x;
  float cell = floor(vLock.z);
  float id = fract(vLock.z);
  vec2 org = vec2(mod(cell, 2.0), 1.0 - floor(cell / 2.0)) * 0.5;
  // cada cartão usa só uma faixa da célula (~1/4): 3 a 4 cachos de ~1 cm, que se leem na distância de jogo
  float x0 = mix(0.06, 0.66, shellHash(vec3(id * 31.0, cell, 1.0)));
  vec2 cuv = vec2(x0 + vLock.y * 0.28, 1.0 - mix(0.0, 0.8, u));
  float a = texture2D(uPelo, org + cuv * 0.5).r;
  // a raiz e as laterais do cartão somem na pele e nos vizinhos (a borda reta desenhava retângulos)
  a *= smoothstep(0.0, 0.3, u) * smoothstep(0.0, 0.2, vLock.y) * smoothstep(1.0, 0.8, vLock.y);
  diffuseColor.a = a;
  // o fio mais claro na folha é o da frente: um pouco mais claro; raiz escura, ponta mais quente
  float tone = mix(0.35, 1.1, a) * mix(0.68, 1.3, shellHash(vec3(id * 97.0, cell, 5.0)));
  diffuseColor.rgb *= mix(0.6, 1.0, u) * tone;
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.1, 1.0, 0.92), u * 0.2);
} else {
  // SUBPELO: só fios finos (sem mechas: mecha recortada por pixel virava spray)
  if (vLen < 0.05 || vLen > 0.45) discard;
  vec3 comb = normalize(vComb);
  vec3 q = vRoot - comb * dot(vRoot, comb) * 0.6;
  float strand = shellHash(floor(q * 900.0));
  if (strand < vShell * 0.85) discard;
  diffuseColor.rgb *= mix(0.35, 0.8, vShell);
}
`;
/** Brilho de cabelo (Kajiya-Kay) ao longo do fio da mecha. A luz que importa é a lanterna, na mão de quem olha: a
 * meia direção fica perto da vista, então o brilho vem do seno entre o fio e a vista. Escala pela luz direta que
 * chega (sem lanterna nem lâmpada, não brilha). */
const SHELL_FRAGMENT_HAIR = /* glsl */ `
if (vLock.w > 0.5) {
  vec3 V = normalize(vViewPosition);
  vec3 Tn = normalize(vTanV);
  float t1 = dot(Tn, V);
  float p1 = pow(sqrt(max(0.0, 1.0 - t1 * t1)), 90.0);
  vec3 T2 = normalize(Tn + normal * 0.3);
  float t2 = dot(T2, V);
  float p2 = pow(sqrt(max(0.0, 1.0 - t2 * t2)), 28.0);
  vec3 irr = reflectedLight.directDiffuse / max(diffuseColor.rgb, vec3(0.02));
  float lum = dot(irr, vec3(0.3333));
  reflectedLight.directSpecular += diffuseColor.rgb * vec3(1.3, 1.0, 0.8) * p2 * 0.18 * lum + 0.0 * p1;
}
`;

export function patchShellShader(shader: { vertexShader: string; fragmentShader: string }): void {
  shader.vertexShader = insert(shader.vertexShader, "#include <common>", SHELL_VERTEX_PARS);
  shader.vertexShader = insert(shader.vertexShader, "#include <begin_vertex>", SHELL_VERTEX_MAIN);
  shader.fragmentShader = insert(shader.fragmentShader, "#include <common>", SHELL_FRAGMENT_PARS);
  shader.fragmentShader = insert(shader.fragmentShader, "#include <color_fragment>", SHELL_FRAGMENT_COLOR);
  shader.fragmentShader = insert(shader.fragmentShader, "#include <lights_fragment_end>", SHELL_FRAGMENT_HAIR);
}

/** Material das cascas: o mesmo pelo do corpo, com os fios recortados por camada. Comprimento máximo em metros. */
/** A folha de fios das mechas (CC0, ver `src/game/CREDITS.md`): carregada uma vez e dividida entre os Vigias. */
export const PELO_URL = "/game/vigia/pelo-mechas.png";
let pelo: { tex: THREE.Texture; users: number } | null = null;
function peloTexture(T: typeof THREE): THREE.Texture {
  if (!pelo) {
    // fora do navegador (testes) não há imagem para carregar: textura vazia, as mechas somem e o resto segue
    const browser = typeof document !== "undefined" && typeof document.createElementNS === "function";
    const tex = browser ? new T.TextureLoader().load(PELO_URL) : new T.Texture();
    tex.colorSpace = T.NoColorSpace;
    tex.generateMipmaps = true;
    tex.minFilter = T.LinearMipmapLinearFilter;
    tex.anisotropy = 4;
    pelo = { tex, users: 0 };
  }
  pelo.users++;
  return pelo.tex;
}
function releasePelo(): void {
  if (pelo && --pelo.users <= 0) {
    pelo.tex.dispose();
    pelo = null;
  }
}

export function createFurShellMaterial(T: typeof THREE, kit: HdKit, length = 0.035): THREE.MeshStandardMaterial {
  // alfa em cobertura (MSAA): a borda do fio fica suave; sem MSAA, o corte em 0,35 ainda segura a forma
  const m = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, alphaTest: 0.35, alphaToCoverage: true });
  const uPelo = { value: peloTexture(T) };
  let released = false;
  m.addEventListener("dispose", () => {
    if (!released) releasePelo();
    released = true;
  });
  m.name = "vigia:cascas";
  attachPatch(m, kit.light, { lit: true, baked: false });
  const before = m.onBeforeCompile.bind(m);
  const key = m.customProgramCacheKey();
  const uFurLen = { value: length };
  m.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer);
    shader.uniforms.uFurLen = uFurLen;
    shader.uniforms.uPelo = uPelo;
    patchShellShader(shader);
  };
  m.customProgramCacheKey = () => `${key}|mechas2`;
  return m;
}
