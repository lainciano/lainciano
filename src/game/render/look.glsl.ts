import { TONE_GLSL } from "./tone";

/**
 * Shaders da cadeia de quadro (`look.ts`). Oclusão de contato, borrão que respeita profundidade e brilho em
 * pirâmide reescritos a partir do `room-at-dawn` (Leon Lin, MIT; ver `src/game/CREDITS.md`).
 */

export const FULLSCREEN_VS = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

export const AO_FS = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tDepth;
uniform mat4 uProj;
uniform mat4 uProjInv;
uniform vec2 uRes;
uniform float uRadius;
uniform float uFrame;
vec3 viewPos(vec2 uv) { float d = texture2D(tDepth, uv).x; vec4 c = uProjInv * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); return c.xyz / c.w; }
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
void main() {
  float d0 = texture2D(tDepth, vUv).x;
  if (d0 >= 0.99999) { gl_FragColor = vec4(1.0, 1e4, 0.0, 1.0); return; }
  vec3 P = viewPos(vUv);
  vec2 px = 1.0 / uRes;
  vec3 dxa = viewPos(vUv + vec2(px.x, 0.0)) - P, dxb = P - viewPos(vUv - vec2(px.x, 0.0));
  vec3 dya = viewPos(vUv + vec2(0.0, px.y)) - P, dyb = P - viewPos(vUv - vec2(0.0, px.y));
  vec3 dx = abs(dxa.z) < abs(dxb.z) ? dxa : dxb, dy = abs(dya.z) < abs(dyb.z) ? dya : dyb;
  vec3 N = normalize(cross(dx, dy));
  float n1 = ign(gl_FragCoord.xy + uFrame * 5.588238), n2 = ign(gl_FragCoord.yx * 1.37 + 31.7 + uFrame * 3.17);
  vec3 rv = vec3(cos(n1 * 6.2831853), sin(n1 * 6.2831853), 0.0);
  vec3 T = normalize(rv - N * dot(rv, N) + vec3(1e-4, 0.0, 0.0)), B = cross(N, T);
  float occ = 0.0, wsum = 0.0;
  const int NS = 10;
  for (int i = 0; i < NS; i++) {
    float fi = (float(i) + n2) / float(NS);
    float a = float(i) * 2.399963 + n1 * 6.2831853;
    float cz = sqrt(1.0 - fi * 0.92), sr = sqrt(1.0 - cz * cz);
    vec3 dir = T * (cos(a) * sr) + B * (sin(a) * sr) + N * cz;
    float f = fract(fi * 7.31 + n1);
    vec3 S = P + dir * uRadius * mix(0.12, 1.0, f * f) + N * 0.004;
    vec4 c = uProj * vec4(S, 1.0);
    vec2 suv = c.xy / c.w * 0.5 + 0.5;
    if (suv.x < 0.0 || suv.x > 1.0 || suv.y < 0.0 || suv.y > 1.0) continue;
    float sz = viewPos(suv).z;
    float range = smoothstep(0.0, 1.0, uRadius / max(1e-4, abs(P.z - sz)));
    occ += step(0.0025, sz - S.z) * range * cz;
    wsum += cz;
  }
  gl_FragColor = vec4(1.0 - occ / max(wsum, 1e-4), -P.z, 0.0, 1.0);
}
`;

export const AO_BLUR_FS = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tAO;
uniform vec2 uDir;
void main() {
  vec4 c = texture2D(tAO, vUv);
  float z = c.y, s = c.x, w = 1.0;
  for (int i = -3; i <= 3; i++) {
    if (i == 0) continue;
    vec4 t = texture2D(tAO, vUv + uDir * float(i) * 1.3);
    float k = exp(-abs(t.y - z) / (0.02 * z + 0.002)) * (1.0 - abs(float(i)) * 0.18);
    s += t.x * k;
    w += k;
  }
  gl_FragColor = vec4(s / w, z, 0.0, 1.0);
}
`;

export const DOWN_FS = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tSrc;
uniform vec2 uTexel;
uniform float uThresh;
void main() {
  vec3 a = texture2D(tSrc, vUv).rgb * 4.0;
  a += texture2D(tSrc, vUv + uTexel * vec2(-1.0, -1.0)).rgb + texture2D(tSrc, vUv + uTexel * vec2(1.0, -1.0)).rgb;
  a += texture2D(tSrc, vUv + uTexel * vec2(-1.0, 1.0)).rgb + texture2D(tSrc, vUv + uTexel * vec2(1.0, 1.0)).rgb;
  a /= 8.0;
  if (uThresh > 0.0) { float l = max(a.r, max(a.g, a.b)); a *= smoothstep(uThresh * 0.5, uThresh * 2.0, l); }
  gl_FragColor = vec4(min(a, vec3(60.0)), 1.0);
}
`;

export const UP_FS = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tSrc;
uniform vec2 uTexel;
void main() {
  vec3 s = texture2D(tSrc, vUv + uTexel * vec2(-1.0, 0.0)).rgb + texture2D(tSrc, vUv + uTexel * vec2(1.0, 0.0)).rgb;
  s += texture2D(tSrc, vUv + uTexel * vec2(0.0, -1.0)).rgb + texture2D(tSrc, vUv + uTexel * vec2(0.0, 1.0)).rgb;
  s = s * 2.0 + texture2D(tSrc, vUv + uTexel * vec2(-1.0, -1.0)).rgb + texture2D(tSrc, vUv + uTexel * vec2(1.0, -1.0)).rgb;
  s += texture2D(tSrc, vUv + uTexel * vec2(-1.0, 1.0)).rgb + texture2D(tSrc, vUv + uTexel * vec2(1.0, 1.0)).rgb;
  gl_FragColor = vec4(s / 12.0, 1.0);
}
`;

export const FINAL_FS = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tColor;
uniform sampler2D tAO;
uniform sampler2D tBloom;
uniform sampler2D tVol;
uniform vec2 uVolPx, uPx;
uniform float uAO, uBloom, uExposure, uGrain, uSeed, uFade, uVolOn, uFilm;
uniform vec3 uShadowTint, uHighTint;
${TONE_GLSL}
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 srgb(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
float hash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
void main() {
  // lente da prova B (antessala-hd/post.js): aberração mínima nas bordas e nitidez leve
  vec2 d = vUv - 0.5; float r2 = dot(d, d); float ca = 0.0022 * uFilm;
  vec3 c;
  c.r = texture2D(tColor, vUv - d * r2 * ca).r;
  c.g = texture2D(tColor, vUv).g;
  c.b = texture2D(tColor, vUv + d * r2 * ca).b;
  c = min(c, vec3(60.0));
  vec3 around = texture2D(tColor, vUv + vec2(uPx.x, 0.0)).rgb + texture2D(tColor, vUv - vec2(uPx.x, 0.0)).rgb + texture2D(tColor, vUv + vec2(0.0, uPx.y)).rgb + texture2D(tColor, vUv - vec2(0.0, uPx.y)).rgb;
  c = max(c + (c - min(around, vec3(240.0)) * 0.25) * 0.22 * uFilm, vec3(0.0));
  float ao = texture2D(tAO, vUv).x;
  c *= mix(1.0, ao, uAO * (1.0 - smoothstep(0.6, 2.5, luma(c))));
  // névoa volumétrica (meia resolução, alisada em cruz como na prova)
  vec3 v = texture2D(tVol, vUv).rgb * 0.4;
  v += (texture2D(tVol, vUv + uVolPx * vec2(1.3, 0.5)).rgb + texture2D(tVol, vUv + uVolPx * vec2(-0.5, 1.3)).rgb + texture2D(tVol, vUv - uVolPx * vec2(1.3, 0.5)).rgb + texture2D(tVol, vUv - uVolPx * vec2(-0.5, 1.3)).rgb) * 0.15;
  c += v * uVolOn;
  c += texture2D(tBloom, vUv).rgb * uBloom;
  c *= uExposure;
  float l = luma(c);
  c *= mix(uShadowTint, uHighTint, smoothstep(0.02, 0.6, l));
  c = uchimura3(c);
  // vinheta e um véu quase neutro (filme da prova)
  c *= mix(1.0, smoothstep(1.2, 0.12, r2 * 1.7), 0.6 * uFilm);
  float lf = luma(c);
  c = mix(c, mix(vec3(lf), c, 0.93) + vec3(0.004, 0.0035, 0.003), uFilm);
  c *= uFade;
  c = srgb(clamp(c, 0.0, 1.0));
  // grão em blocos de 1,5 px, mais forte nos meios-tons escuros
  vec2 cell = floor(gl_FragCoord.xy / 1.5);
  float g = hash(cell + fract(uSeed * 7.31) * 311.0) + hash(cell.yx + fract(uSeed * 3.17) * 127.0) - 1.0;
  float ls = luma(c);
  c += g * (uGrain * 0.63 * (1.0 - smoothstep(0.05, 0.75, ls) * 0.75)) + (hash(gl_FragCoord.xy + uSeed) - 0.5) / 255.0;
  gl_FragColor = vec4(c, 1.0);
}
`;
