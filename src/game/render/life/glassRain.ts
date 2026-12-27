import type * as THREE from "three";

/**
 * Gotas correndo no vidro (F1; prova `prova-b2/scene.js` 353–389, `antessala-hd/vivo.js` 200–220): cada coluna tem uma
 * gota com rastro, numa velocidade sua, mais as gotinhas paradas. Tudo no shader, em quadriláteros colados às vidraças
 * (uma chamada para a janela inteira). O lá fora do jogo é pintado, então a refração é a da gota: o lado de baixo mostra
 * o céu claro de cabeça para baixo, a borda escurece e o alto pega o brilho da sala (a lâmpada âmbar). O relâmpago acende
 * cada gota. `uQ` = o nível (2 duas camadas com refração, 1 uma camada, 0 simples).
 */

export type GlassQuad = {
  /** Pose do quadrilátero (plano XY local, normal +Z para dentro da sala). */
  matrix: THREE.Matrix4;
  w: number;
  h: number;
  /** Canto de baixo à esquerda no plano da janela inteira (metros), para as gotas seguirem de uma vidraça à outra. */
  at: readonly [number, number];
};

export type GlassRain = {
  mesh: THREE.Mesh;
  update(o: { t: number; wet: number; flash: number; q: 0 | 1 | 2; room: readonly [number, number, number] }): void;
  dispose(): void;
};

const VS = /* glsl */ `
attribute vec2 aWin;
varying vec2 vWin;
void main() {
  vWin = aWin;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const FS = /* glsl */ `
precision highp float;
uniform float uTime, uWet, uFlash, uQ;
uniform vec3 uRoom;
varying vec2 vWin;
float h(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
void main() {
  // a densidade da prova (plano de 0,9 x 1,1 m)
  vec2 uv = vWin / vec2(0.9, 1.1);
  float head = 0., trail = 0., lower = 0., glint = 0., rim = 0.;
  for (int l = 0; l < 2; l++) {
    if (float(l) > uQ - 1. && l > 0) break;
    float s = l == 0 ? 17. : 31.;
    vec2 g = uv * vec2(s, s * .45);
    float col = floor(g.x);
    float sp = .12 + h(vec2(col, float(l))) * .5;
    float y = fract(g.y * .5 + uTime * sp + h(vec2(col, 7.)) * 9. + sin(uTime * 2. * sp + col) * .04);
    float x = fract(g.x) - .5 - sin(g.y * 3. + col) * .08;
    float on = step(.45, h(vec2(col, 21. + float(l))));
    vec2 d = vec2(x, (y - .12) * 2.2);
    float r = length(d);
    float hd = on * smoothstep(.14, .03, r);
    head += hd;
    trail += on * smoothstep(.07, .0, abs(x)) * smoothstep(.75, .12, y) * step(.12, y);
    // refração: o céu de cabeça para baixo na metade de baixo da gota; a borda escura; o alto pega a sala
    lower += hd * smoothstep(.02, -.08, d.y);
    rim += on * smoothstep(.15, .11, r) * smoothstep(.07, .12, r);
    glint += on * smoothstep(.04, .0, length(d - vec2(-.035, .055)));
  }
  float still = uQ > .5 ? smoothstep(.8, .95, n(uv * vec2(80., 96.))) : 0.;
  // contra o lá fora claro a gota se lê pela lente: borda escura, o lábio de baixo claro (o céu invertido), o alto
  // com o brilho da sala; o rastro e as gotinhas paradas só escurecem um pouco o vidro molhado
  float a = clamp(head * .8 + trail * .38 + still * .45 + rim * .55, 0., 1.) * uWet;
  vec3 c = vec3(.035, .045, .06);
  c = mix(c, vec3(.13, .16, .21), clamp(lower * 1.5, 0., 1.));
  c = mix(c, vec3(.004, .005, .008), clamp(rim, 0., 1.) * .8);
  c += uRoom * glint * (uQ > 1.5 ? 2.2 : 1.1);
  c += vec3(.55, .68, .95) * uFlash * (head + trail * .5 + still) * 1.4;
  a = max(a, clamp(glint * uWet * (uQ > .5 ? .9 : .5), 0., 1.));
  gl_FragColor = vec4(c, a);
}`;

export function createGlassRain(T: typeof THREE, quads: readonly GlassQuad[]): GlassRain {
  const pos: number[] = [];
  const win: number[] = [];
  const index: number[] = [];
  const v = new T.Vector3();
  for (const q of quads) {
    const base = pos.length / 3;
    for (const [sx, sy] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ]) {
      v.set((sx - 0.5) * q.w, (sy - 0.5) * q.h, 0).applyMatrix4(q.matrix);
      pos.push(v.x, v.y, v.z);
      win.push(q.at[0] + sx * q.w, q.at[1] + sy * q.h);
    }
    index.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute("aWin", new T.Float32BufferAttribute(win, 2));
  geo.setIndex(index);
  geo.computeBoundingSphere();
  const u = { uTime: { value: 0 }, uWet: { value: 0 }, uFlash: { value: 0 }, uQ: { value: 2 }, uRoom: { value: new T.Vector3() } };
  const mat = new T.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, uniforms: u, transparent: true, depthWrite: false, side: T.DoubleSide });
  const mesh = new T.Mesh(geo, mat);
  mesh.name = "vida:gotas-vidro";
  mesh.renderOrder = 3;
  mesh.userData.lit = false;
  mesh.userData.dynamic = true;
  mesh.userData.life = true;
  mesh.castShadow = mesh.receiveShadow = false;
  return {
    mesh,
    update(o) {
      u.uTime.value = o.t;
      u.uWet.value = o.wet;
      u.uFlash.value = o.flash;
      u.uQ.value = o.q;
      u.uRoom.value.set(o.room[0], o.room[1], o.room[2]);
      mesh.visible = o.wet > 0.002 || o.flash > 0.01;
    },
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}
