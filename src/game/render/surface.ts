import type * as THREE from "three";
import { GLSL_DECODE } from "./light/codec";

/**
 * Material de alta fidelidade (spec do transplante §4, decisão A3): `MeshStandardMaterial` com um remendo pequeno
 * por `onBeforeCompile` que soma a luz assada por vértice à irradiância indireta do three. Mantém esqueleto,
 * instâncias, a sombra da lanterna (a única luz do three na cena) e os mapas físicos. As âncoras do remendo são
 * conferidas por teste contra o three instalado (versão travada).
 *
 * - `baked` (padrão): lê os atributos da luz assada (`render/light/apply.ts`) e mistura os grupos pelos uniformes.
 * - `baked: false`: objetos que se movem (mãos, itens, cachorro) recebem a luz plana `uUnbaked` até as sondas do T2.
 * - `lit: false`: sem remendo (emissores, céu).
 * A direção dominante vem assada em mundo e vai para o espaço de vista no vértice, porque `normal` e
 * `nonPerturbedNormal` do three estão em vista no fragmento.
 */

export type LightUniforms = {
  uGroupA: { value: THREE.Vector3 };
  uGroupB: { value: THREE.Vector3 };
  uGroupS: { value: THREE.Vector4 };
  uSecColor: { value: THREE.Vector3[] };
  uDirStrength: { value: number };
  uUnbaked: { value: THREE.Vector3 };
};

export function createLightUniforms(three: typeof THREE): LightUniforms {
  return {
    uGroupA: { value: new three.Vector3(1, 1, 1) },
    uGroupB: { value: new three.Vector3(1, 1, 1) },
    uGroupS: { value: new three.Vector4(1, 1, 1, 1) },
    uSecColor: { value: [0, 1, 2, 3].map(() => new three.Vector3(1, 1, 1)) },
    uDirStrength: { value: 0.6 },
    uUnbaked: { value: new three.Vector3(0.12, 0.12, 0.13) },
  };
}

export type SurfaceParams = {
  color?: THREE.ColorRepresentation;
  map?: THREE.Texture | null;
  normalMap?: THREE.Texture | null;
  /** Oclusão, rugosidade e metal nos canais R, G e B (convenção do three). */
  ormMap?: THREE.Texture | null;
  /** Aspereza pintada (prova B: sai do mesmo desenho da cor e da altura). */
  roughnessMap?: THREE.Texture | null;
  normalScale?: number;
  roughness?: number;
  metalness?: number;
  emissive?: THREE.ColorRepresentation;
  emissiveIntensity?: number;
  transparent?: boolean;
  opacity?: number;
  side?: THREE.Side;
  alphaTest?: number;
  vertexColors?: boolean;
  alphaToCoverage?: boolean;
  /** false = não recebe luz assada (emissores, céu). */
  lit?: boolean;
  /** false = recebe a luz plana provisória em vez dos atributos assados. */
  baked?: boolean;
};

export const ANCHORS = {
  vertex: ["#include <common>", "#include <begin_vertex>"],
  fragment: ["#include <common>", "#include <lights_fragment_maps>"],
} as const;

const VERTEX_PARS = /* glsl */ `
attribute vec4 aLa;
attribute vec2 aDa;
attribute vec4 aLb;
attribute vec2 aDb;
attribute vec4 aLs;
varying vec3 vIrrA;
varying vec3 vDirA;
varying vec3 vIrrB;
varying vec3 vDirB;
varying vec4 vSec;
${GLSL_DECODE}
`;

const VERTEX_MAIN = /* glsl */ `
vIrrA = decodeRgbm(aLa);
vIrrB = decodeRgbm(aLb);
vSec = decodeSec(aLs);
vDirA = normalize(mat3(viewMatrix) * decodeOct(aDa));
vDirB = normalize(mat3(viewMatrix) * decodeOct(aDb));
`;

const FRAGMENT_PARS_BAKED = /* glsl */ `
uniform vec3 uGroupA;
uniform vec3 uGroupB;
uniform vec4 uGroupS;
uniform vec3 uSecColor[4];
uniform float uDirStrength;
varying vec3 vIrrA;
varying vec3 vDirA;
varying vec3 vIrrB;
varying vec3 vDirB;
varying vec4 vSec;
`;

const FRAGMENT_MAIN_BAKED = /* glsl */ `
#if defined( RE_IndirectDiffuse )
{
  float kA = clamp(1.0 + uDirStrength * (dot(normal, vDirA) - dot(nonPerturbedNormal, vDirA)), 0.0, 2.0);
  float kB = clamp(1.0 + uDirStrength * (dot(normal, vDirB) - dot(nonPerturbedNormal, vDirB)), 0.0, 2.0);
  vec3 bakedLight = vIrrA * uGroupA * kA + vIrrB * uGroupB * kB;
  bakedLight += vSec.x * uGroupS.x * uSecColor[0] + vSec.y * uGroupS.y * uSecColor[1];
  bakedLight += vSec.z * uGroupS.z * uSecColor[2] + vSec.w * uGroupS.w * uSecColor[3];
  irradiance += bakedLight;
}
#endif
#if defined( RE_IndirectSpecular )
{
  // brilho da lâmpada e do luar a partir da direção dominante assada (lightmap direcional): o tampo, o piso e o latão
  // reluzem como na prova B sem luz em tempo real (M1)
  vec3 sA = BRDF_GGX( vDirA, geometryViewDir, normal, material ) * step( 0.001, dot( normal, vDirA ) );
  vec3 sB = BRDF_GGX( vDirB, geometryViewDir, normal, material ) * step( 0.001, dot( normal, vDirB ) );
  reflectedLight.directSpecular += vIrrA * uGroupA * sA + vIrrB * uGroupB * sB;
}
#endif
#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
  // o difuso do ambiente já está na luz assada: do reflexo da sala fica só o especular (M1)
  iblIrradiance = vec3( 0.0 );
#endif
`;

const FRAGMENT_PARS_UNBAKED = /* glsl */ `
uniform vec3 uUnbaked;
`;

const FRAGMENT_MAIN_UNBAKED = /* glsl */ `
#if defined( RE_IndirectDiffuse )
  irradiance += uUnbaked;
#endif
`;

function insertAfter(src: string, anchor: string, text: string, where: string): string {
  const at = src.indexOf(anchor);
  if (at < 0 || src.indexOf(anchor, at + anchor.length) >= 0) {
    throw new Error(`surface: a âncora "${anchor}" do ${where} não aparece uma vez só no shader do three; o remendo precisa ser revisto para esta versão do three`);
  }
  const end = at + anchor.length;
  return src.slice(0, end) + "\n" + text + src.slice(end);
}

/** Remenda o par de shaders (puro). Lança se faltar âncora. */
export function patchShader(shader: { vertexShader: string; fragmentShader: string }, baked: boolean): void {
  for (const a of ANCHORS.vertex) insertAfter(shader.vertexShader, a, "", "vértice");
  for (const a of ANCHORS.fragment) insertAfter(shader.fragmentShader, a, "", "fragmento");
  if (baked) {
    shader.vertexShader = insertAfter(shader.vertexShader, ANCHORS.vertex[0], VERTEX_PARS, "vértice");
    shader.vertexShader = insertAfter(shader.vertexShader, ANCHORS.vertex[1], VERTEX_MAIN, "vértice");
    shader.fragmentShader = insertAfter(shader.fragmentShader, ANCHORS.fragment[0], FRAGMENT_PARS_BAKED, "fragmento");
    shader.fragmentShader = insertAfter(shader.fragmentShader, ANCHORS.fragment[1], FRAGMENT_MAIN_BAKED, "fragmento");
  } else {
    shader.fragmentShader = insertAfter(shader.fragmentShader, ANCHORS.fragment[0], FRAGMENT_PARS_UNBAKED, "fragmento");
    shader.fragmentShader = insertAfter(shader.fragmentShader, ANCHORS.fragment[1], FRAGMENT_MAIN_UNBAKED, "fragmento");
  }
}

export function createSurface(three: typeof THREE, p: SurfaceParams, light: LightUniforms): THREE.MeshStandardMaterial {
  const { ormMap, lit = true, baked = true, ...rest } = p;
  const m = new three.MeshStandardMaterial({
    color: rest.color ?? 0xffffff,
    map: rest.map ?? null,
    normalMap: rest.normalMap ?? null,
    roughness: rest.roughness ?? 1,
    metalness: rest.metalness ?? 0,
    emissive: rest.emissive ?? 0x000000,
    emissiveIntensity: rest.emissiveIntensity ?? 1,
    transparent: rest.transparent ?? false,
    opacity: rest.opacity ?? 1,
    side: rest.side ?? three.FrontSide,
    alphaTest: rest.alphaTest ?? 0,
    vertexColors: rest.vertexColors ?? false,
    alphaToCoverage: rest.alphaToCoverage ?? false,
  });
  if (rest.roughnessMap) m.roughnessMap = rest.roughnessMap;
  if (rest.normalScale !== undefined) m.normalScale.set(rest.normalScale, rest.normalScale);
  if (ormMap) {
    m.aoMap = ormMap;
    m.roughnessMap = ormMap;
    m.metalnessMap = ormMap;
  }
  attachPatch(m, light, { lit, baked });
  return m;
}

/** Liga (ou troca) o remendo num material padrão já existente; também usado pelo gêmeo assado do kit. */
export function attachPatch(m: THREE.MeshStandardMaterial, light: LightUniforms, o: { lit: boolean; baked: boolean }): void {
  const key = `surface:${o.lit ? 1 : 0}:${o.baked ? 1 : 0}`;
  m.customProgramCacheKey = () => key;
  m.onBeforeCompile = o.lit
    ? (shader) => {
        Object.assign(shader.uniforms, light);
        patchShader(shader, o.baked);
      }
    : () => {};
  m.userData.surface = { lit: o.lit, baked: o.baked };
  m.needsUpdate = true;
}
