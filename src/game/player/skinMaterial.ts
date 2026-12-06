import type * as THREE from "three";
import type { MaterialKit } from "../render/materials";
import { attachPatch, type LightUniforms } from "../render/surface";

/**
 * Pele (F4, 06/12): `MeshPhysicalMaterial` com a cor por vértice da escultura (`handSculpt.ts`) e, no shader:
 * - textura fina da pele em código (poros e microvincos, ruído 3D no espaço de ligação: gruda na pele ao dobrar),
 *   como relevo por derivadas da tela, que some quando o detalhe fica menor que o pixel (sem cintilar);
 * - unha mais lisa e brilhante que a pele (atributo `aSkin.x`);
 * - luz de preenchimento com "wrap" (a luz atravessa um pouco a borda, como pele) e a borda avermelhada da
 *   translucidez (`uSss`), porque a mão vive no escuro e só a luz plana a deixava chapada.
 * Com o kit da alta fidelidade, recebe também o remendo de luz do `surface.ts` (objeto que se move).
 */

export type SkinUniforms = {
  uFill: { value: THREE.Color };
  uFillDir: { value: THREE.Vector3 };
  uSss: { value: number };
  uPore: { value: number };
};

export type SkinMaterial = { material: THREE.MeshPhysicalMaterial; uniforms: SkinUniforms };

const VERTEX_PARS = /* glsl */ `
attribute vec2 aSkin;
attribute vec2 aNail;
varying vec2 vSkin;
varying vec2 vNail;
varying vec3 vSkinPos;
`;
const VERTEX_MAIN = /* glsl */ `
vSkin = aSkin;
vNail = aNail;
vSkinPos = position;
`;

const FRAGMENT_PARS = /* glsl */ `
uniform vec3 uFill;
uniform vec3 uFillDir;
uniform float uSss;
uniform float uPore;
varying vec2 vSkin;
varying vec2 vNail;
varying vec3 vSkinPos;
/** Distância (em unidades da unha) à borda: negativa dentro. A cutícula é um arco; a ponta livre, reta e arredondada. */
float nailDist(vec2 n) {
  if (n.x < -8.0) return 9.0;
  float u0 = -0.04 + 0.16 * n.y * n.y;
  return max(max(u0 - n.x, abs(n.y) - 1.0), n.x - 1.0 + 0.12 * n.y * n.y);
}
float nailMask(vec2 n) {
  float d = nailDist(n);
  float w = max(fwidth(d), 0.02);
  return 1.0 - smoothstep(-w, w, d);
}
float skinHash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float skinNoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(skinHash(i), skinHash(i + vec3(1, 0, 0)), f.x), mix(skinHash(i + vec3(0, 1, 0)), skinHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(skinHash(i + vec3(0, 0, 1)), skinHash(i + vec3(1, 0, 1)), f.x), mix(skinHash(i + vec3(0, 1, 1)), skinHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
/** Altura da pele em metros: poros (~0,35 mm, cavados) e microvincos cruzados (~1 mm), com o desvanecer por pixel. */
float skinHeight(vec3 p) {
  float px = length(fwidth(p));
  // o detalhe fino some abaixo do pixel: na distância de jogo não vale calcular (renderizador por software agradece)
  if (px > 0.0008) return 0.00002 * skinNoise(p * 380.0);
  float pores = 1.0 - smoothstep(0.22, 0.42, skinNoise(p * 2900.0));
  float fadeP = 1.0 - smoothstep(0.00012, 0.00028, px);
  float lines = abs(skinNoise(p * vec3(900.0, 1300.0, 1100.0)) - 0.5) * 2.0;
  float fadeL = 1.0 - smoothstep(0.0003, 0.0008, px);
  float broad = skinNoise(p * 380.0);
  return -0.00003 * pores * fadeP - 0.000025 * (1.0 - smoothstep(0.0, 0.18, lines)) * fadeL + 0.00002 * broad;
}
`;

const FRAGMENT_COLOR = /* glsl */ `
float nailM = nailMask(vNail);
if (nailM > 0.0) {
  // placa rosada sobre o leito, lúnula clara na base, borda livre esbranquiçada e translúcida
  vec3 bed = diffuseColor.rgb * vec3(1.06, 0.86, 0.84) + vec3(0.025, 0.012, 0.01);
  float lunula = (1.0 - smoothstep(0.14, 0.22, vNail.x + 0.25 * vNail.y * vNail.y)) * (1.0 - smoothstep(0.55, 0.8, abs(vNail.y)));
  bed = mix(bed, bed * 1.18 + vec3(0.03), lunula * 0.8);
  float free = smoothstep(0.86, 0.93, vNail.x);
  bed = mix(bed, vec3(0.62, 0.55, 0.48), free * 0.75);
  diffuseColor.rgb = mix(diffuseColor.rgb, bed, nailM);
}
`;
const FRAGMENT_ROUGH = /* glsl */ `
{
  float r = skinNoise(vSkinPos * 420.0);
  roughnessFactor = mix(roughnessFactor * (0.85 + 0.3 * r), 0.22, nailM);
}
`;

const FRAGMENT_NORMAL = /* glsl */ `
{
  float nd = nailDist(vNail);
  // sulco da cutícula e das dobras laterais (não na ponta livre) e a placa um pouco acima da pele
  float groove = exp(-(nd * nd) / 0.0045) * (1.0 - smoothstep(0.8, 0.95, vNail.x));
  float h = skinHeight(vSkinPos) * (1.0 - nailM) * uPore - 0.00011 * groove + 0.00006 * nailM;
  // em milímetros: em metros o determinante some (subfluxo) e a normal vira NaN (clarão no bloom)
  vec3 dpx = dFdx(-vViewPosition) * 1000.0;
  vec3 dpy = dFdy(-vViewPosition) * 1000.0;
  float dhx = dFdx(h) * 1000.0;
  float dhy = dFdy(h) * 1000.0;
  vec3 r1 = cross(dpy, normal);
  vec3 r2 = cross(normal, dpx);
  float det = dot(dpx, r1);
  vec3 grad = sign(det) * (dhx * r1 + dhy * r2);
  vec3 bent = abs(det) * normal - grad;
  if (dot(bent, bent) > 1e-12) normal = normalize(bent);
}
`;

const FRAGMENT_LIGHT = /* glsl */ `
{
  vec3 L = normalize(uFillDir);
  float wrap = max(0.0, (dot(normal, L) + 0.5) / 1.5);
  reflectedLight.indirectDiffuse += uFill * wrap * wrap * diffuseColor.rgb;
  float edge = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0);
  reflectedLight.indirectDiffuse += (uFill * 0.6 + vec3(0.02)) * uSss * edge * vec3(1.0, 0.42, 0.32);
}
`;

const insert = (src: string, anchor: string, text: string) => {
  const at = src.indexOf(anchor);
  if (at < 0) throw new Error(`pele: âncora "${anchor}" ausente no shader do three`);
  return src.slice(0, at + anchor.length) + "\n" + text + src.slice(at + anchor.length);
};

/** O shader remendado (puro, testável sem GPU). */
export function patchSkinShader(shader: { vertexShader: string; fragmentShader: string }): void {
  shader.vertexShader = insert(shader.vertexShader, "#include <common>", VERTEX_PARS);
  shader.vertexShader = insert(shader.vertexShader, "#include <begin_vertex>", VERTEX_MAIN);
  shader.fragmentShader = insert(shader.fragmentShader, "#include <common>", FRAGMENT_PARS);
  shader.fragmentShader = insert(shader.fragmentShader, "#include <color_fragment>", FRAGMENT_COLOR);
  shader.fragmentShader = insert(shader.fragmentShader, "#include <roughnessmap_fragment>", FRAGMENT_ROUGH);
  shader.fragmentShader = insert(shader.fragmentShader, "#include <normal_fragment_maps>", FRAGMENT_NORMAL);
  shader.fragmentShader = insert(shader.fragmentShader, "#include <lights_fragment_end>", FRAGMENT_LIGHT);
}

export function createSkinMaterial(T: typeof THREE, kit: MaterialKit): SkinMaterial {
  const material = new T.MeshPhysicalMaterial({
    vertexColors: true,
    roughness: 0.52,
    metalness: 0,
    specularIntensity: 0.55,
  });
  material.name = "jogador:pele";
  const uniforms: SkinUniforms = {
    uFill: { value: new T.Color(0.05, 0.042, 0.036) },
    uFillDir: { value: new T.Vector3(-0.45, 0.55, 0.7).normalize() },
    uSss: { value: 0.6 },
    uPore: { value: 1 },
  };
  const light = (kit as MaterialKit & { light?: LightUniforms }).light;
  if (light) attachPatch(material, light, { lit: true, baked: false });
  const before = material.onBeforeCompile.bind(material);
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    patchSkinShader(shader);
  };
  material.customProgramCacheKey = () => `${key}|pele2`;
  return { material, uniforms };
}
