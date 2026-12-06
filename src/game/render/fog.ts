/**
 * Névoa volumétrica da alta fidelidade (auditoria de 06/12, M1; prova B §1.7, `antessala-hd/post.js`): em meia
 * resolução, uma marcha de raio pela profundidade da cena acumula poeira iluminada por volumes descritos em DADOS pela
 * sala (até 2 cones: lâmpadas, com uma caixa que faz sombra; até 2 fachos: luar ou céu entrando por uma janela, com
 * grade opcional) e pelo cone da lanterna (dinâmico), com acúmulo no tempo por reprojeção do quadro anterior. O peso de
 * cada volume segue o grupo de luz dele (a lâmpada que pisca escurece o cone junto). Puro: tipos, empacotamento e GLSL.
 */

export type V3 = readonly [number, number, number];
export type Rgb = readonly [number, number, number];
export type FogGroup = "A" | "B" | "fixo";

/** Cone de luz no ar (lâmpada): `outer`/`inner` em radianos a partir do eixo; `block` é uma caixa que faz sombra (o balcão). */
export type FogCone = { at: V3; dir: V3; outer: number; inner: number; color: Rgb; power: number; group: FogGroup; block?: { min: V3; max: V3 } };

/**
 * Facho que entra por uma abertura (janela): `dir` é para onde a luz anda; `plane` é o plano da abertura (x = at ou
 * z = at); `rect` = [y0, y1, u0, u1] (altura e o outro eixo horizontal); `bars` desenha a grade (passo e largura).
 */
export type FogBeam = {
  dir: V3;
  plane: { axis: "x" | "z"; at: number };
  rect: readonly [number, number, number, number];
  bars?: { spacing: number; width: number };
  color: Rgb;
  power: number;
  group: FogGroup;
};

export type FogSpec = { cones: FogCone[]; beams: FogBeam[]; dust: number; ambient: Rgb; reach: number };

export const FOG_CONES = 2;
export const FOG_BEAMS = 2;

export type FogPacked = {
  coneCount: number;
  coneAt: number[];
  coneDir: number[];
  /** (cos fora, cos dentro) por cone. */
  coneCos: number[];
  coneColor: number[];
  coneBlockMin: number[];
  coneBlockMax: number[];
  /** 1 = tem caixa de sombra. */
  coneHasBlock: number[];
  beamCount: number;
  beamDir: number[];
  /** (eixo: 0 = x, 1 = z; posição do plano) por facho. */
  beamPlane: number[];
  beamRect: number[];
  /** (passo, largura; passo 0 = sem grade). */
  beamBars: number[];
  beamColor: number[];
  dust: number;
  ambient: number[];
  reach: number;
};

const norm = (v: V3): [number, number, number] => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const pad = (a: number[], n: number) => (a.length >= n ? a.slice(0, n) : [...a, ...new Array(n - a.length).fill(0)]);
const round = (x: number) => Math.round(x * 1e6) / 1e6;

/** Empacota a sala em arrays fixos; `weights` = o peso atual dos grupos de luz A e B. `null` = sem névoa. */
export function packFog(spec: FogSpec | null, weights: { A: number; B: number }): FogPacked {
  const w = (g: FogGroup) => (g === "A" ? weights.A : g === "B" ? weights.B : 1);
  const cones = spec?.cones.slice(0, FOG_CONES) ?? [];
  const beams = spec?.beams.slice(0, FOG_BEAMS) ?? [];
  return {
    coneCount: cones.length,
    coneAt: pad(cones.flatMap((c) => [...c.at]), FOG_CONES * 3),
    coneDir: pad(cones.flatMap((c) => norm(c.dir)), FOG_CONES * 3),
    coneCos: pad(cones.flatMap((c) => [Math.cos(c.outer), Math.cos(c.inner)]), FOG_CONES * 2),
    coneColor: pad(cones.flatMap((c) => c.color.map((x) => round(x * c.power * w(c.group)))), FOG_CONES * 3),
    coneBlockMin: pad(cones.flatMap((c) => [...(c.block?.min ?? [0, 0, 0])]), FOG_CONES * 3),
    coneBlockMax: pad(cones.flatMap((c) => [...(c.block?.max ?? [0, 0, 0])]), FOG_CONES * 3),
    coneHasBlock: pad(cones.map((c) => (c.block ? 1 : 0)), FOG_CONES),
    beamCount: beams.length,
    beamDir: pad(beams.flatMap((b) => norm(b.dir)), FOG_BEAMS * 3),
    beamPlane: pad(beams.flatMap((b) => [b.plane.axis === "x" ? 0 : 1, b.plane.at]), FOG_BEAMS * 2),
    beamRect: pad(beams.flatMap((b) => [...b.rect]), FOG_BEAMS * 4),
    beamBars: pad(beams.flatMap((b) => [b.bars?.spacing ?? 0, b.bars?.width ?? 0]), FOG_BEAMS * 2),
    beamColor: pad(beams.flatMap((b) => b.color.map((x) => round(x * b.power * w(b.group)))), FOG_BEAMS * 3),
    dust: spec?.dust ?? 0,
    ambient: [...(spec?.ambient ?? [0, 0, 0])],
    reach: spec?.reach ?? 5.5,
  };
}

/** O shader da marcha, com `steps` passos (o nível decide: 28 alto, 16 médio, 0 baixo = sem passe). */
export function fogFragment(steps: number): string | null {
  if (steps <= 0) return null;
  return /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tDepth, tHistory;
uniform mat4 uInvProj, uCamWorld, prevVP;
uniform vec3 uCamPos;
uniform float uTime, uFrame, uBlend, uDust, uReach;
uniform vec3 uAmbient;
uniform int uCones, uBeams;
uniform vec3 uConeAt[${FOG_CONES}], uConeDir[${FOG_CONES}], uConeColor[${FOG_CONES}], uConeMin[${FOG_CONES}], uConeMax[${FOG_CONES}];
uniform vec2 uConeCos[${FOG_CONES}];
uniform float uConeBlock[${FOG_CONES}];
uniform vec3 uBeamDir[${FOG_BEAMS}], uBeamColor[${FOG_BEAMS}];
uniform vec2 uBeamPlane[${FOG_BEAMS}], uBeamBars[${FOG_BEAMS}];
uniform vec4 uBeamRect[${FOG_BEAMS}];
uniform vec3 uFlashAt, uFlashDir, uFlashColor;
uniform vec2 uFlashCos;
float h3(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.-2.*f);
  return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x), mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x), f.y),
             mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x), mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x), f.y), f.z); }
float blocked(vec3 p, vec3 L, vec3 b0, vec3 b1){ vec3 d = L - p; vec3 inv = 1. / d; vec3 a = (b0 - p) * inv, b = (b1 - p) * inv;
  vec3 lo = min(a,b), hi = max(a,b); float t0 = max(max(lo.x,lo.y),max(lo.z,0.)), t1 = min(min(hi.x,hi.y),min(hi.z,1.));
  return step(t0, t1); }
vec3 cone(vec3 p, vec3 at, vec3 dir, vec2 cs, vec3 col){
  vec3 d = p - at; float r = length(d); float k = smoothstep(cs.x, cs.y, dot(d / max(r, 1e-4), dir));
  return col * (k * .062 / (.3 + r * r * 2.6)); }
void main(){
  float depth = texture2D(tDepth, vUv).x;
  vec4 v = uInvProj * vec4(vUv * 2. - 1., depth * 2. - 1., 1.); v /= v.w;
  vec3 end = (uCamWorld * v).xyz; vec3 ray = end - uCamPos; float full = length(ray); ray /= max(full, 1e-4);
  float len = min(full, uReach); float dt = len / ${steps.toFixed(1)};
  float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))) + uFrame * .618034);
  vec3 acc = vec3(0.);
  for (int i = 0; i < ${steps}; i++) {
    vec3 p = uCamPos + ray * ((float(i) + jitter) * dt);
    float dust = (.45 + n3(p * 3.1 + vec3(uTime * .035, -uTime * .05, uTime * .02)) * .75 + n3(p * 11. - uTime * .09) * .35) * uDust;
    for (int c = 0; c < ${FOG_CONES}; c++) {
      if (c >= uCones) break;
      float sh = uConeBlock[c] > .5 ? 1. - blocked(p, uConeAt[c], uConeMin[c], uConeMax[c]) : 1.;
      acc += cone(p, uConeAt[c], uConeDir[c], uConeCos[c], uConeColor[c]) * sh * dust * dt;
    }
    acc += cone(p, uFlashAt, uFlashDir, uFlashCos, uFlashColor) * dust * dt;
    for (int b = 0; b < ${FOG_BEAMS}; b++) {
      if (b >= uBeams) break;
      vec3 D = uBeamDir[b]; float axisZ = uBeamPlane[b].x;
      float along = axisZ > .5 ? D.z : D.x; float pc = axisZ > .5 ? p.z : p.x;
      float t = (pc - uBeamPlane[b].y) / (abs(along) > 1e-3 ? along : 1e-3);
      if (t <= 0.) continue;
      vec3 q = p - D * t; float u = axisZ > .5 ? q.x : q.z; vec4 R = uBeamRect[b];
      float m = smoothstep(R.x, R.x + .06, q.y) * smoothstep(R.y, R.y - .06, q.y) * smoothstep(R.z, R.z + .06, u) * smoothstep(R.w, R.w - .06, u);
      if (m <= 0.) continue;
      float bar = 1.;
      if (uBeamBars[b].x > 0.) bar = smoothstep(.07, .2, abs(fract((u - (R.z + R.w) * .5) / uBeamBars[b].x + .5) - .5)) * smoothstep(.012, .03, abs(q.y - (R.x + R.y) * .5));
      float beyond = smoothstep(0., .25, t) / (1. + t * t * .3);
      acc += uBeamColor[b] * (m * bar * beyond * dust * .13) * dt;
    }
    acc += uAmbient * dust * dt;
  }
  vec4 was = prevVP * vec4(uCamPos + ray * min(full, 1.8), 1.); vec2 huv = was.xy / was.w * .5 + .5;
  float keep = uBlend * step(0., huv.x) * step(huv.x, 1.) * step(0., huv.y) * step(huv.y, 1.);
  gl_FragColor = vec4(mix(acc, texture2D(tHistory, huv).rgb, keep), 1.);
}
`;
}
