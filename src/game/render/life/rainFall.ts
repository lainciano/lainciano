import type * as THREE from "three";
import { RAIN_STRIDE } from "./rainField";

/**
 * A chuva lá fora (F1; prova `scene.js` 381–385: "fios finos e inclinados"): cada gota é um fio (dois vértices) que o
 * shader faz cair pela altura da queda, com o vento inclinando; uma chamada só para a janela, a copa e a varanda. Sem
 * triângulos. O médio desenha o começo do arranjo (`rainField` embaralha); o relâmpago acende todos os fios.
 */

export type RainFall = {
  mesh: THREE.LineSegments;
  update(o: { t: number; amount: number; level: number; flash: number }): void;
  dispose(): void;
};

const VS = /* glsl */ `
attribute vec4 aDrop;
attribute float aLit;
attribute float aEnd;
uniform float uTime, uTop, uBottom, uLen, uWind;
varying float vA;
void main() {
  float H = uTop - uBottom;
  float y = uTop - mod(aDrop.z * H + uTime * aDrop.w, H);
  float len = uLen * aDrop.w / 7.5;
  vec3 p = vec3(aDrop.x + uWind * (y - uBottom) * .02, y + aEnd * len, aDrop.y);
  p.x -= aEnd * len * uWind;
  // some perto do chão e do alto da queda (sem fio cortado seco)
  float edge = smoothstep(uBottom, uBottom + .25, y) * smoothstep(uTop, uTop - .5, y);
  vA = aLit * edge * (1. - aEnd * .8);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
}`;

const FS = /* glsl */ `
precision highp float;
uniform vec3 uColor;
uniform float uFlash, uAmount;
varying float vA;
void main() {
  gl_FragColor = vec4(uColor * vA * uAmount * (1. + uFlash * 7.), 1.);
}`;

export function createRainFall(T: typeof THREE, field: Float32Array, o: { top: number; bottom: number; color: readonly [number, number, number] }): RainFall {
  const count = field.length / RAIN_STRIDE;
  const drop = new Float32Array(count * 2 * 4);
  const lit = new Float32Array(count * 2);
  const end = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const f = i * RAIN_STRIDE;
    for (let e = 0; e < 2; e++) {
      const k = i * 2 + e;
      drop.set([field[f], field[f + 1], field[f + 2], field[f + 3]], k * 4);
      lit[k] = field[f + 4];
      end[k] = e;
    }
  }
  const geo = new T.BufferGeometry();
  // a posição real é do shader; o atributo só dá a contagem e uma esfera para o três
  geo.setAttribute("position", new T.BufferAttribute(new Float32Array(count * 2 * 3), 3));
  geo.setAttribute("aDrop", new T.BufferAttribute(drop, 4));
  geo.setAttribute("aLit", new T.BufferAttribute(lit, 1));
  geo.setAttribute("aEnd", new T.BufferAttribute(end, 1));
  const u = {
    uTime: { value: 0 },
    uTop: { value: o.top },
    uBottom: { value: o.bottom },
    uLen: { value: 0.22 },
    uWind: { value: 0.12 },
    uColor: { value: new T.Vector3(o.color[0], o.color[1], o.color[2]) },
    uFlash: { value: 0 },
    uAmount: { value: 0 },
  };
  const mat = new T.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, uniforms: u, transparent: true, depthWrite: false, blending: T.AdditiveBlending });
  const mesh = new T.LineSegments(geo, mat);
  mesh.name = "vida:chuva";
  mesh.frustumCulled = false;
  mesh.userData.lit = false;
  mesh.userData.dynamic = true;
  mesh.userData.life = true;
  return {
    mesh,
    update(s) {
      u.uTime.value = s.t;
      u.uAmount.value = s.amount;
      u.uFlash.value = s.flash;
      const n = Math.round(count * Math.max(0, Math.min(1, s.level)));
      geo.setDrawRange(0, n * 2);
      mesh.visible = n > 0 && s.amount > 0.002;
    },
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}
