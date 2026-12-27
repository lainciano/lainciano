import type * as THREE from "three";
import type { MaterialKit } from "../render/materials";
import { attachPatch, type LightUniforms } from "../render/surface";
import type { SkinUniforms } from "./skinMaterial";

/**
 * Tecido da manga (M4): `MeshPhysicalMaterial` com brilho de lã (`sheen`) e, no shader, tudo em código pelas
 * coordenadas do tecido (`aCloth`, em metros, de `handSleeve.ts`): a sarja diagonal com a trama, a penugem, as duas
 * linhas de pesponto do punho e as da costura (pontos de linha em relevo, mais claros), o desgaste na beirada da
 * bainha e o fundo das dobras mais escuro. O detalhe some quando fica menor que o pixel (sem cintilar). Sem textura
 * nenhuma (nada de PSX): a mesma luz de preenchimento morna da pele (os uniformes dela) para não sumir no escuro.
 */

const VERTEX_PARS = /* glsl */ `
attribute vec3 aCloth;
varying vec3 vCloth;
`;
const VERTEX_MAIN = /* glsl */ `
vCloth = aCloth;
`;

const FRAGMENT_PARS = /* glsl */ `
uniform vec3 uFill;
uniform vec3 uFillDir;
varying vec3 vCloth;
float clothHash(vec2 p) {
  p = fract(p * vec2(0.3183, 0.3679) + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * (p.x + p.y));
}
float clothNoise(vec2 x) {
  vec2 i = floor(x);
  vec2 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(clothHash(i), clothHash(i + vec2(1, 0)), f.x), mix(clothHash(i + vec2(0, 1)), clothHash(i + vec2(1, 1)), f.x), f.y);
}
/** Pontos de linha ao longo de \`t\` (m) numa fileira em \`d\` (m de distância da fileira): 1 no fio, 0 fora. */
float stitchRow(float t, float d, float px) {
  float pitch = 0.0034;
  float ph = fract(t / pitch);
  float dash = smoothstep(0.0, 0.12, ph) * (1.0 - smoothstep(0.62, 0.74, ph));
  float w = max(0.00028, px * 0.7);
  return dash * exp(-(d * d) / (w * w));
}
/** Relevo do tecido (m): sarja 2/2 a 45°, trama, penugem e os pontos. \`thread\` sai 0..1 onde há linha de costura. */
float clothHeight(vec3 c, float px, out float thread, out float edge) {
  float arc = c.x;
  float path = c.y;
  thread = 0.0;
  edge = 0.0;
  float h = 0.0;
  // sarja: diagonais de 1,1 mm; a trama cruza a 0,55 mm (some antes do pixel)
  float fadeT = 1.0 - smoothstep(0.00025, 0.0007, px);
  if (fadeT > 0.0) {
    float diag = (arc + path) / 0.0011;
    float rib = abs(fract(diag) - 0.5) * 2.0;
    float weave = abs(fract(arc / 0.00055) - 0.5) * abs(fract(path / 0.00055) - 0.5) * 4.0;
    // cada fio da diagonal com espessura própria (o tecido não é uma estampa regular)
    float yarn = 0.75 + 0.5 * clothHash(vec2(floor(diag), floor(path / 0.0021)));
    h += fadeT * (0.00011 * (1.0 - rib * rib) * yarn + 0.00003 * weave);
  }
  // penugem e irregularidade do fio (mais larga: aparece de longe também)
  h += 0.00003 * clothNoise(vec2(arc, path) * 2600.0) * (1.0 - smoothstep(0.0003, 0.0009, px));
  h += 0.00004 * clothNoise(vec2(arc * 300.0, path * 120.0));
  // pesponto duplo no punho (7 e 10 mm da beirada) e a costura dupla da manga (±2,4 mm da costura)
  float fadeS = 1.0 - smoothstep(0.0009, 0.002, px);
  if (fadeS > 0.0 && path > 0.0) {
    float s1 = stitchRow(arc, path - 0.007, px) + stitchRow(arc + 0.0012, path - 0.0102, px);
    float s2 = (stitchRow(path, abs(arc) - 0.0024, px)) * smoothstep(0.03, 0.04, path);
    thread = clamp(s1 + s2, 0.0, 1.0) * fadeS;
    h += 0.00016 * thread;
  }
  // beirada da bainha: puída (penugem mais alta e clara)
  edge = exp(-(path * path) / (0.0028 * 0.0028));
  h += 0.00004 * edge * clothNoise(vec2(arc, path) * 4000.0);
  return h;
}
`;

const FRAGMENT_COLOR = /* glsl */ `
float clothPx = length(fwidth(vCloth.xy));
float clothThread = 0.0;
float clothEdge = 0.0;
float clothH = clothHeight(vCloth, clothPx, clothThread, clothEdge);
{
  // fio com leve variação de tingimento; forro bem mais escuro; fundo das dobras escuro; linha da costura mais clara
  // mescla da lã: fios claros e escuros misturados (pontilhado no tamanho do fio) e manchas largas de uso
  float heather = clothHash(vec2(floor((vCloth.x + vCloth.y) / 0.0011), floor(vCloth.y / 0.0007)));
  float heatherFade = 1.0 - smoothstep(0.0004, 0.0012, clothPx);
  float dye = (0.88 + 0.24 * clothNoise(vec2(vCloth.x * 90.0, vCloth.y * 25.0))) * mix(1.0, 0.72 + 0.56 * heather, 0.6 * heatherFade);
  float lining = smoothstep(-0.002, -0.0045, vCloth.y);
  vec3 c = diffuseColor.rgb * dye;
  c *= 1.0 - 0.5 * clamp(vCloth.z, 0.0, 1.0);
  c = mix(c, c * 0.42, lining);
  c = mix(c, vec3(0.062, 0.058, 0.05), clothThread * 0.8);
  c = mix(c, c * 1.45 + vec3(0.01), clothEdge * 0.55);
  diffuseColor.rgb = c;
}
`;

const FRAGMENT_ROUGH = /* glsl */ `
roughnessFactor = clamp(roughnessFactor - 0.12 * clothThread + 0.05 * clothEdge, 0.4, 1.0);
`;

const FRAGMENT_NORMAL = /* glsl */ `
{
  vec3 dpx = dFdx(-vViewPosition) * 1000.0;
  vec3 dpy = dFdy(-vViewPosition) * 1000.0;
  float dhx = dFdx(clothH) * 1000.0;
  float dhy = dFdy(clothH) * 1000.0;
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
  float wrap = max(0.0, (dot(normal, normalize(uFillDir)) + 0.6) / 1.6);
  reflectedLight.indirectDiffuse += uFill * wrap * diffuseColor.rgb * (1.0 - 0.5 * clamp(vCloth.z, 0.0, 1.0));
}
`;

const insert = (src: string, anchor: string, text: string) => {
  const at = src.indexOf(anchor);
  if (at < 0) throw new Error(`tecido: âncora "${anchor}" ausente no shader do three`);
  return src.slice(0, at + anchor.length) + "\n" + text + src.slice(at + anchor.length);
};

/** O shader remendado (puro, testável sem GPU). */
export function patchClothShader(shader: { vertexShader: string; fragmentShader: string }): void {
  shader.vertexShader = insert(shader.vertexShader, "#include <common>", VERTEX_PARS);
  shader.vertexShader = insert(shader.vertexShader, "#include <begin_vertex>", VERTEX_MAIN);
  shader.fragmentShader = insert(shader.fragmentShader, "#include <common>", FRAGMENT_PARS);
  shader.fragmentShader = insert(shader.fragmentShader, "#include <color_fragment>", FRAGMENT_COLOR);
  shader.fragmentShader = insert(shader.fragmentShader, "#include <roughnessmap_fragment>", FRAGMENT_ROUGH);
  shader.fragmentShader = insert(shader.fragmentShader, "#include <normal_fragment_maps>", FRAGMENT_NORMAL);
  shader.fragmentShader = insert(shader.fragmentShader, "#include <lights_fragment_end>", FRAGMENT_LIGHT);
}

/** Lã cinza-grafite da jaqueta (cor linear), fosca, com o brilho rasante da fibra. */
export const CLOTH = { color: [0.044, 0.045, 0.04], roughness: 0.88, sheen: 1, sheenRoughness: 0.55, sheenColor: [0.16, 0.16, 0.15] } as const;

export function createClothMaterial(T: typeof THREE, kit: MaterialKit, skin: SkinUniforms): THREE.MeshPhysicalMaterial {
  const material = new T.MeshPhysicalMaterial({
    color: new T.Color(...CLOTH.color),
    roughness: CLOTH.roughness,
    metalness: 0,
    sheen: CLOTH.sheen,
    sheenRoughness: CLOTH.sheenRoughness,
    sheenColor: new T.Color(...CLOTH.sheenColor),
    specularIntensity: 0.3,
    // dois lados: pela ponta do cotovelo se vê o avesso, não o fundo da cena
    side: 2,
  });
  material.name = "jogador:manga";
  const light = (kit as MaterialKit & { light?: LightUniforms }).light;
  if (light) attachPatch(material, light, { lit: true, baked: false });
  const before = material.onBeforeCompile.bind(material);
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer);
    shader.uniforms.uFill = skin.uFill;
    shader.uniforms.uFillDir = skin.uFillDir;
    patchClothShader(shader);
  };
  material.customProgramCacheKey = () => `${key}|tecido1`;
  return material;
}
