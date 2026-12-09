import type * as THREE from "three";

/**
 * Partículas em GPU (F1): o vapor que sobe e some (prova `scene.js` 533–552: doze nuvens que crescem e apagam em
 * `sin(a·π)`) e a poeira no cone da lâmpada (prova `scene.js` 520–532: 520 grãos âmbar somados). Pontos com tudo no
 * shader: o CPU só troca o tempo, a força de cada fonte e a cor da luz que bate nela. O tamanho é em metros (o ponto
 * cresce com a perto da câmera); a escala sai da janela de desenho na hora do quadro.
 */

export type V3 = readonly [number, number, number];

const SCALE_VS = /* glsl */ `
uniform float uScale;
float pointPx(float metres, vec4 mv) { return metres * uScale / max(.05, -mv.z); }
`;

/** Liga `uScale` à altura da janela de desenho e ao campo de visão no quadro (o alvo da cadeia muda com o nível). */
function bindScale(T: typeof THREE, points: THREE.Points, u: { uScale: { value: number } }) {
  const vp = new T.Vector4();
  points.onBeforeRender = (renderer, _scene, camera) => {
    renderer.getCurrentViewport(vp);
    const fov = (camera as THREE.PerspectiveCamera).fov ?? 60;
    u.uScale.value = vp.w / (2 * Math.tan((fov * Math.PI) / 360));
  };
}

/* ------------------------------------------------------------------ vapor */

export const STEAM_SOURCES = 4;

export type SteamSource = {
  at: V3;
  /** Força (0..1): 0 apaga a fonte. */
  power: number;
  /** Cor da luz que bate no vapor (linear). */
  tint: V3;
  /** Ciclo (1/s) e altura da subida (m): a chaleira cantando sobe rápido e alto; a caneca, devagar. */
  speed: number;
  rise: number;
};

export type Steam = {
  points: THREE.Points;
  update(o: { t: number; perSource: number; sources: readonly SteamSource[]; still: boolean }): void;
  dispose(): void;
};

const STEAM_VS = /* glsl */ `
attribute vec4 aSeed;
uniform float uTime;
uniform vec4 uAt[${STEAM_SOURCES}];
uniform vec2 uMove[${STEAM_SOURCES}];
uniform vec3 uTint[${STEAM_SOURCES}];
uniform float uPer;
varying float vA;
varying vec2 vSeed;
varying vec3 vTint;
${SCALE_VS}
void main() {
  int e = int(aSeed.x + .5);
  vec4 at = uAt[e];
  vec2 mv2 = uMove[e];
  float a = fract(aSeed.y + uTime * mv2.x);
  // a fumaça abre e enrola enquanto sobe
  vec3 p = at.xyz + vec3(
    sin(a * 7. + aSeed.y * 19.) * .02 * a + aSeed.z * .012 * (.3 + a),
    a * mv2.y,
    cos(a * 5. + aSeed.y * 11.) * .018 * a + aSeed.w * .012 * (.3 + a));
  vec4 mv = modelViewMatrix * vec4(p, 1.);
  float size = .03 + a * .09;
  gl_PointSize = max(1., pointPx(size, mv));
  // só os primeiros pontos de cada fonte no médio
  float keep = step(aSeed.z * .5 + .5, uPer);
  vA = sin(a * 3.14159) * at.w * keep;
  vSeed = aSeed.yw;
  vTint = uTint[e];
  gl_Position = projectionMatrix * mv;
}`;

const STEAM_FS = /* glsl */ `
precision highp float;
uniform float uTime;
varying float vA;
varying vec2 vSeed;
varying vec3 vTint;
float h(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
void main() {
  vec2 q = gl_PointCoord - .5;
  float d = length(q) * 2.;
  if (d > 1. || vA < .002) discard;
  // fiapo: ruído que corre para cima dentro do ponto
  float wisp = n(q * 4. + vSeed * 13. + vec2(0., -uTime * .6)) * .65 + n(q * 9. + vSeed * 7.) * .35;
  float a = smoothstep(1., .15, d) * smoothstep(.25, .75, wisp) * vA;
  gl_FragColor = vec4(vTint, a);
}`;

export function createSteam(T: typeof THREE, perSourceMax: number): Steam {
  const total = perSourceMax * STEAM_SOURCES;
  const seed = new Float32Array(total * 4);
  let s = 77;
  const r = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
  for (let e = 0; e < STEAM_SOURCES; e++)
    for (let i = 0; i < perSourceMax; i++) {
      const k = (e * perSourceMax + i) * 4;
      // aSeed.z sobe com o índice para o médio guardar uma parte espalhada pela fase
      seed.set([e, i / perSourceMax + r() * 0.03, (i / perSourceMax) * 2 - 1, r() * 2 - 1], k);
    }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.BufferAttribute(new Float32Array(total * 3), 3));
  geo.setAttribute("aSeed", new T.BufferAttribute(seed, 4));
  const u = {
    uTime: { value: 0 },
    uScale: { value: 800 },
    uPer: { value: 1 },
    uAt: { value: Array.from({ length: STEAM_SOURCES }, () => new T.Vector4()) },
    uMove: { value: Array.from({ length: STEAM_SOURCES }, () => new T.Vector2(0.075, 0.2)) },
    uTint: { value: Array.from({ length: STEAM_SOURCES }, () => new T.Vector3(1, 1, 1)) },
  };
  // a cor da luz em cada fonte desce do vértice (o fragmento não sabe de qual fonte é)
  const mat = new T.ShaderMaterial({ vertexShader: STEAM_VS, fragmentShader: STEAM_FS, uniforms: u, transparent: true, depthWrite: false });
  const points = new T.Points(geo, mat);
  points.name = "vida:vapor";
  points.frustumCulled = false;
  points.renderOrder = 4;
  points.userData.lit = false;
  points.userData.dynamic = true;
  points.userData.life = true;
  bindScale(T, points, u);
  let frozen: number | null = null;
  return {
    points,
    update(o) {
      // parado com movimento reduzido: o vapor fica onde está, mais fraco
      if (o.still) frozen ??= o.t;
      else frozen = null;
      u.uTime.value = frozen ?? o.t;
      u.uPer.value = perSourceMax > 0 ? Math.min(1, o.perSource / perSourceMax) : 0;
      let any = false;
      for (let e = 0; e < STEAM_SOURCES; e++) {
        const src = o.sources[e];
        const power = src ? Math.max(0, Math.min(1, src.power)) * (o.still ? 0.5 : 1) : 0;
        if (src) {
          u.uAt.value[e].set(src.at[0], src.at[1], src.at[2], power * 0.09);
          u.uMove.value[e].set(src.speed, src.rise);
          u.uTint.value[e].set(src.tint[0], src.tint[1], src.tint[2]);
        } else u.uAt.value[e].w = 0;
        any ||= power > 0.001;
      }
      points.visible = any && o.perSource > 0;
    },
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}

/* ------------------------------------------------------------------ poeira no cone */

export type Dust = {
  points: THREE.Points;
  update(o: { t: number; count: number; lamp: number; still: boolean }): void;
  dispose(): void;
};

const DUST_VS = /* glsl */ `
attribute vec4 aBase;
uniform float uTime;
varying float vA;
${SCALE_VS}
void main() {
  float i = aBase.w;
  vec3 p = aBase.xyz + vec3(sin(uTime * .21 + i) * .018, sin(uTime * .13 + i * 1.7) * .025, cos(uTime * .17 + i * .6) * .018);
  vec4 mv = modelViewMatrix * vec4(p, 1.);
  float px = pointPx(.0045, mv);
  gl_PointSize = max(1., px);
  // grão menor que um pixel apaga em vez de virar um pixel cheio
  vA = min(1., px) * (.6 + .4 * sin(uTime * .7 + i * 3.1));
  gl_Position = projectionMatrix * mv;
}`;

const DUST_FS = /* glsl */ `
precision highp float;
uniform vec3 uColor;
varying float vA;
void main() {
  float d = length(gl_PointCoord - .5) * 2.;
  gl_FragColor = vec4(uColor * vA * smoothstep(1., .2, d), 1.);
}`;

/** Grãos espalhados no cone da lâmpada em `at`, abrindo até `spread` m de raio a `length` m abaixo (prova: 0,12 + t·0,65). */
export function createDust(T: typeof THREE, at: V3, count: number, cone: { top: number; spread: number; length: number }): Dust {
  const base = new Float32Array(count * 4);
  let s = 5;
  const r = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
  for (let i = 0; i < count; i++) {
    const t = r();
    const rad = Math.sqrt(r()) * (cone.top + t * cone.spread);
    const a = r() * Math.PI * 2;
    base.set([at[0] + Math.cos(a) * rad, at[1] - t * cone.length, at[2] + Math.sin(a) * rad, i], i * 4);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.BufferAttribute(new Float32Array(count * 3), 3));
  geo.setAttribute("aBase", new T.BufferAttribute(base, 4));
  const color = new T.Color("#ffcf9a");
  const u = { uTime: { value: 0 }, uScale: { value: 800 }, uColor: { value: new T.Vector3() } };
  const mat = new T.ShaderMaterial({ vertexShader: DUST_VS, fragmentShader: DUST_FS, uniforms: u, transparent: true, depthWrite: false, blending: T.AdditiveBlending });
  const points = new T.Points(geo, mat);
  points.name = "vida:poeira";
  points.frustumCulled = false;
  points.userData.lit = false;
  points.userData.dynamic = true;
  points.userData.life = true;
  bindScale(T, points, u);
  let frozen: number | null = null;
  return {
    points,
    update(o) {
      if (o.still) frozen ??= o.t;
      else frozen = null;
      u.uTime.value = frozen ?? o.t;
      // prova: opacidade 0,4 × a lâmpada
      const k = 0.4 * Math.max(0, o.lamp);
      u.uColor.value.set(color.r * k, color.g * k, color.b * k);
      const n = Math.min(count, Math.max(0, Math.round(o.count)));
      geo.setDrawRange(0, n);
      points.visible = n > 0 && k > 0.004;
    },
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}
