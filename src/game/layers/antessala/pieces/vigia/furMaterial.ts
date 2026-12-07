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
uniform float uFurLen;
varying float vShell;
varying vec3 vRoot;
varying float vLen;
varying vec3 vComb;
`;
const SHELL_VERTEX_MAIN = /* glsl */ `
vShell = aShell;
vRoot = position;
vLen = aFur.w;
vComb = aFur.xyz;
{
  // pelo longo e ondulado (o Tiago): a casca sobe pela normal, o fio deita na direção do pelo e cede ao peso na
  // ponta; a onda corre de lado, com fase que muda de mecha em mecha (~2 cm), então cada mecha ondula diferente
  float len = aFur.w * uFurLen;
  vec3 n = normalize(objectNormal);
  vec3 comb = aFur.xyz;
  vec3 side = cross(n, comb);
  side = dot(side, side) > 1e-8 ? normalize(side) : vec3(1.0, 0.0, 0.0);
  float ph = dot(position, vec3(61.0, 47.0, 53.0));
  float s = aShell;
  float wave = sin(s * 8.5 + ph) * s;
  float lift = sin(s * 8.5 + ph + 1.7) * s;
  // o pelo longo (a juba) fica mais armado; o curto deita
  float puff = 0.4 + 0.3 * aFur.w;
  float wave2 = sin(s * 13.0 + ph * 1.7) * s * 0.35;
  transformed += n * (s * puff + lift * 0.14) * len + comb * s * (0.35 + 0.65 * s) * len * 0.95 + side * (wave + wave2) * len * 0.45 + vec3(0.0, -1.0, 0.0) * s * s * len * 0.3;
}
`;
const SHELL_FRAGMENT_PARS = /* glsl */ `
varying float vShell;
varying vec3 vRoot;
varying float vLen;
varying vec3 vComb;
float shellHash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
`;
const SHELL_FRAGMENT_COLOR = /* glsl */ `
{
  if (vLen < 0.05) discard;
  // coordenada da raiz encolhida no sentido do pelo: mechas e fios viram listras compridas deitadas no corpo
  vec3 comb = normalize(vComb);
  vec3 q = vRoot - comb * dot(vRoot, comb) * 0.72;
  vec3 cell = floor(q * 1100.0);
  float strand = shellHash(cell);
  float t;
  float d = 0.0;
  float width = 1.0;
  float tone = 1.0;
  if (vLen < 0.3) {
    // pelo curto (pernas, cabeça): só fios finos, sem mechas (mecha em pelo curto vira granulado)
    t = vShell;
    if (strand < t * 0.9) discard;
  } else {
    // pelo longo cai em MECHAS (~1 cm de largura): cada mecha afina até a ponta, os fios de dentro dela vão até a
    // altura dela e a mecha inteira tem um tom próprio (é o que faz ler "mecha" e não tapete de penugem)
    vec3 lp = q * 95.0;
    vec3 lc = floor(lp);
    float lh = shellHash(lc + 3.1);
    vec3 jitter = vec3(shellHash(lc + 11.0), shellHash(lc + 23.0), shellHash(lc + 37.0)) - 0.5;
    t = vShell / mix(0.55, 1.0, lh);
    // a mecha ondula: o centro dela anda de lado enquanto sobe (cada mecha com a sua fase e o seu lado)
    vec3 wdir = normalize(vec3(shellHash(lc + 61.0), shellHash(lc + 67.0), shellHash(lc + 71.0)) - 0.5 + 1e-3);
    vec3 curl = wdir * sin(t * 7.5 + lh * 6.283) * 0.4 * t;
    d = length(fract(lp) - 0.5 - jitter * 0.35 - curl);
    if (t > 1.0) discard;
    width = 0.62 * pow(1.0 - t, 0.8) + 0.06;
    if (d > width || strand < t * 0.55) discard;
    tone = mix(0.84, 1.14, shellHash(lc + 51.0)) * mix(1.0, 0.7, d / width);
    // a onda pega luz: crista clara e vale escuro correndo ao longo da mecha (~2,4 cm), como nas fotos do Tiago
    tone *= 0.8 + 0.34 * (0.5 + 0.5 * sin(dot(vRoot, comb) * 260.0 + lh * 6.283 + vShell * 3.0));
  }
  // raiz escura (sombra do pelo), ponta mais clara e quente; borda da mecha mais escura (volume)
  diffuseColor.rgb *= mix(0.45, 1.1, vShell) * tone;
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.15, 1.0, 0.85), vShell * 0.35);
}
`;

export function patchShellShader(shader: { vertexShader: string; fragmentShader: string }): void {
  shader.vertexShader = insert(shader.vertexShader, "#include <common>", SHELL_VERTEX_PARS);
  shader.vertexShader = insert(shader.vertexShader, "#include <begin_vertex>", SHELL_VERTEX_MAIN);
  shader.fragmentShader = insert(shader.fragmentShader, "#include <common>", SHELL_FRAGMENT_PARS);
  shader.fragmentShader = insert(shader.fragmentShader, "#include <color_fragment>", SHELL_FRAGMENT_COLOR);
}

/** Material das cascas: o mesmo pelo do corpo, com os fios recortados por camada. Comprimento máximo em metros. */
export function createFurShellMaterial(T: typeof THREE, kit: HdKit, length = 0.09): THREE.MeshStandardMaterial {
  const m = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0 });
  m.name = "vigia:cascas";
  attachPatch(m, kit.light, { lit: true, baked: false });
  const before = m.onBeforeCompile.bind(m);
  const key = m.customProgramCacheKey();
  const uFurLen = { value: length };
  m.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer);
    shader.uniforms.uFurLen = uFurLen;
    patchShellShader(shader);
  };
  m.customProgramCacheKey = () => `${key}|cascas8`;
  return m;
}
