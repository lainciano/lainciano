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
attribute vec4 aJoint;
attribute vec4 aPalm;
varying vec2 vSkin;
varying vec2 vNail;
varying vec3 vSkinPos;
varying vec4 vJoint;
varying vec4 vPalm;
`;
const VERTEX_MAIN = /* glsl */ `
vSkin = aSkin;
vNail = aNail;
vSkinPos = position;
vJoint = aJoint;
vPalm = aPalm;
`;

const FRAGMENT_PARS = /* glsl */ `
uniform vec3 uFill;
uniform vec3 uFillDir;
uniform float uSss;
uniform float uPore;
varying vec2 vSkin;
varying vec2 vNail;
varying vec3 vSkinPos;
varying vec4 vJoint;
varying vec4 vPalm;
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
  return -0.000034 * pores * fadeP - 0.00004 * (1.0 - smoothstep(0.0, 0.2, lines)) * fadeL + 0.00002 * broad;
}
float gauss1(float x, float w) { return exp(-(x * x) / (w * w)); }
/**
 * Juntas (M4, \`skinDetail.ts\`): no dorso, rugas em arco (abertas para a ponta, quebradas, mais juntas no meio da
 * junta); na palma, o vinco duplo de flexão. Altura em metros (negativo = sulco); \`cav\` 0..1 escurece o fundo.
 */
float jointRelief(vec4 j, float px, out float cav) {
  cav = 0.0;
  float fade = 1.0 - smoothstep(0.00035, 0.0009, px);
  if (j.w <= 0.001 || fade <= 0.0) return 0.0;
  float s = j.x;
  float up = j.y;
  float side = j.z;
  float dors = smoothstep(0.05, 0.5, up);
  float q = s + 0.0024 * side * side;
  float pitch = 0.00072;
  float ph = q / pitch + 0.35 * skinNoise(vSkinPos * 900.0);
  float line = abs(fract(ph) - 0.5) * 2.0;
  float groove = 1.0 - smoothstep(0.0, clamp(0.3 + 1.4 * px / pitch, 0.3, 1.0), line);
  float brk = smoothstep(0.22, 0.5, skinNoise(vec3(floor(ph) * 3.7, side * 2.6 + floor(ph) * 1.3, 0.5)));
  float env = gauss1(q, 0.0042) * (0.55 + 0.45 * gauss1(side, 0.7));
  float dorsal = groove * brk * env * dors;
  float vol = smoothstep(-0.1, -0.5, up) * (1.0 - smoothstep(0.75, 1.05, abs(side)));
  float crease = max(gauss1(abs(s) - 0.0007, 0.00024), 0.7 * gauss1(s, 0.0002)) * vol;
  cav = (dorsal * 0.85 + crease) * j.w * fade;
  return (-0.000075 * dorsal - 0.00011 * crease) * j.w * fade;
}
/** Linhas da palma (coração, cabeça e vida), no referencial da mão (\`aPalm\`): só na palma, nunca nas polpas dobradas. */
float palmLines(vec4 pl, float px) {
  if (pl.w > -0.2 || pl.z > 0.026) return 0.0;
  float fade = (1.0 - smoothstep(0.0005, 0.0013, px)) * smoothstep(-0.2, -0.6, pl.w);
  if (fade <= 0.0) return 0.0;
  vec2 p = pl.xy;
  float wob = 0.00025 * skinNoise(vec3(p * 900.0, 3.0));
  float yh = 0.068 + 0.007 * smoothstep(-0.035, 0.012, p.x) + wob;
  float heart = gauss1(p.y - yh, 0.00042) * smoothstep(-0.038, -0.03, p.x) * smoothstep(0.016, 0.006, p.x);
  float head = gauss1(p.y - (0.052 + 0.2 * p.x) + wob, 0.00038) * smoothstep(-0.03, -0.02, p.x) * smoothstep(0.034, 0.024, p.x);
  float a = atan(0.028 - p.y, 0.04 - p.x);
  float life = gauss1(length(p - vec2(0.04, 0.028)) - 0.028 + wob, 0.00048) * smoothstep(-1.25, -1.05, a) * smoothstep(0.42, 0.25, a);
  return max(heart, max(head, life)) * fade;
}
/** Veias do dorso: três cordões macios que sobem do pulso para entre os nós e somem antes deles (relevo e tom). */
float dorsalVeins(vec4 pl, float px) {
  if (pl.w < 0.2) return 0.0;
  float fade = (1.0 - smoothstep(0.002, 0.005, px)) * smoothstep(0.2, 0.6, pl.w);
  if (fade <= 0.0) return 0.0;
  float t = clamp(pl.y / 0.06, 0.0, 1.0);
  float v = 0.0;
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float cx = mix(0.011 - fi * 0.0125, 0.015 - fi * 0.0105, t) + 0.0024 * sin(t * 4.2 + fi * 2.1);
    float w = 0.0021 * (1.0 - 0.3 * t);
    v = max(v, gauss1(pl.x - cx, w) * smoothstep(0.002, 0.018, pl.y) * smoothstep(0.062, 0.04, pl.y) * (0.6 + 0.4 * skinNoise(vec3(pl.xy * 300.0, fi))));
  }
  return v * fade;
}
`;

const FRAGMENT_COLOR = /* glsl */ `
float nailM = nailMask(vNail);
float skinPx = length(fwidth(vSkinPos));
float jointCav = 0.0;
float jointH = jointRelief(vJoint, skinPx, jointCav);
float palmL = palmLines(vPalm, skinPx);
float veinM = dorsalVeins(vPalm, skinPx);
// fundo dos vincos mais escuro e mais vermelho; veia levemente azulada e dessaturada sob a pele
diffuseColor.rgb *= 1.0 - 0.22 * clamp(jointCav, 0.0, 1.0) * (1.0 - nailM) - 0.18 * palmL;
{
  // tom irregular da pele: manchas largas (sangue e pigmento) e pintinhas raras, só fora da unha
  float m1 = skinNoise(vSkinPos * 140.0);
  float m2 = skinNoise(vSkinPos * 520.0 + 7.0);
  vec3 tint = mix(vec3(1.04, 0.95, 0.92), vec3(0.97, 1.0, 1.01), m1);
  float freckle = smoothstep(0.82, 0.9, m2) * smoothstep(0.5, 0.7, skinNoise(vSkinPos * 60.0 + 3.0));
  diffuseColor.rgb *= mix(vec3(1.0), tint * (1.0 - 0.18 * freckle), 1.0 - nailM);
}
diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.9, 0.92, 1.0), 0.4 * veinM);
{
  // cutícula: pele mais seca e clara rente à base da unha
  float nd0 = nailDist(vNail);
  float cut = exp(-((nd0 - 0.05) * (nd0 - 0.05)) / 0.0016) * (1.0 - smoothstep(0.55, 0.8, vNail.x)) * step(-8.0, vNail.x);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.12, 1.06, 1.02), 0.6 * cut * (1.0 - nailM));
}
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
  // nós mais secos (ásperos); palma e polpas com a oleosidade da pele (mais lisas)
  float knuckle = vJoint.w * smoothstep(0.1, 0.6, vJoint.y);
  float volar = max(smoothstep(-0.1, -0.6, vPalm.w), smoothstep(-0.1, -0.6, vJoint.y) * step(0.001, vJoint.w));
  float rough = roughnessFactor * (0.85 + 0.3 * r) + 0.12 * knuckle - 0.07 * volar;
  roughnessFactor = mix(rough, 0.16, nailM);
}
`;

const FRAGMENT_NORMAL = /* glsl */ `
{
  float nd = nailDist(vNail);
  // sulco da cutícula e das dobras laterais (não na ponta livre) e a placa um pouco acima da pele
  float groove = exp(-(nd * nd) / 0.0045) * (1.0 - smoothstep(0.8, 0.95, vNail.x));
  float h = skinHeight(vSkinPos) * (1.0 - nailM) * uPore - 0.00011 * groove + 0.00006 * nailM;
  h += (jointH - 0.0001 * palmL + 0.00016 * veinM) * (1.0 - nailM);
  // a placa da unha com estrias longitudinais finíssimas
  h += 0.000006 * nailM * sin(vNail.y * 40.0 + skinNoise(vSkinPos * 600.0) * 2.0) * (1.0 - smoothstep(0.0006, 0.0012, skinPx));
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

const FRAGMENT_COAT = /* glsl */ `
#ifdef USE_CLEARCOAT
material.clearcoat *= nailM;
#endif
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
  shader.fragmentShader = insert(shader.fragmentShader, "#include <lights_physical_fragment>", FRAGMENT_COAT);
  shader.fragmentShader = insert(shader.fragmentShader, "#include <lights_fragment_end>", FRAGMENT_LIGHT);
}

export function createSkinMaterial(T: typeof THREE, kit: MaterialKit): SkinMaterial {
  const material = new T.MeshPhysicalMaterial({
    vertexColors: true,
    roughness: 0.52,
    metalness: 0,
    specularIntensity: 0.55,
    // só a placa da unha recebe a camada (o shader multiplica pela máscara): o brilho próprio da unha
    clearcoat: 0.7,
    clearcoatRoughness: 0.16,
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
  material.customProgramCacheKey = () => `${key}|pele3`;
  return { material, uniforms };
}
