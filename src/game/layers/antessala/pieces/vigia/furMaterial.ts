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
  vec3 up = abs(dir.y) < 0.9 ? vec3(0, 1, 0) : vec3(1, 0, 0);
  vec3 a = normalize(cross(dir, up));
  vec3 b = cross(dir, a);
  float along = dot(p, dir);
  vec2 q = vec2(dot(p, a), dot(p, b));
  float px = length(fwidth(p));
  float fine = furNoise(vec2(q.x * 1400.0 + q.y * 300.0, along * (110.0 - 60.0 * len)));
  float lock = furNoise(vec2(q.x * 170.0 + q.y * 90.0, along * (22.0 - 10.0 * len)));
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
const FRAGMENT_ROUGH = /* glsl */ `
roughnessFactor = mix(0.42, roughnessFactor, smoothstep(0.0, 0.12, vFur.w));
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
}

export function createFurMaterial(T: typeof THREE, kit: HdKit): THREE.MeshPhysicalMaterial {
  const m = new T.MeshPhysicalMaterial({
    vertexColors: true,
    roughness: 0.8,
    metalness: 0,
    sheen: 1,
    sheenColor: new T.Color(0.2, 0.17, 0.14),
    sheenRoughness: 0.42,
    specularIntensity: 0.35,
  });
  m.name = "vigia:pelo";
  attachPatch(m, kit.light, { lit: true, baked: false });
  const before = m.onBeforeCompile.bind(m);
  const key = m.customProgramCacheKey();
  m.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer);
    patchFurShader(shader);
  };
  m.customProgramCacheKey = () => `${key}|pelo1`;
  return m;
}
