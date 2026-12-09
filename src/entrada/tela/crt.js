// O tubo: a imagem do sistema passa por um acúmulo de fósforo (rastro) e é mostrada num vidro
// curvo com máscara, linhas de varredura, convergência, halo, sujeira e o reflexo da janela
// que fica atrás de quem olha.
import * as THREE from "three";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";
import { JANELA_GLSL } from "./janela.js";

export const GW = 0.32; // vidro visível
export const GH = 0.24;
export const CURVE = 0.82; // raio da calota
export const RAST = 0.95; // quanto do vidro a varredura ocupa
export const BACK = { z: 2.2, cx: 0.92, cy: 1.5, hw: 0.42, hh: 0.6 }; // a janela atrás de quem olha (mundo)

export const glassZ = (x, y) => Math.sqrt(CURVE * CURVE - x * x - y * y) - CURVE;

const VERT = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }";

export function createPhosphor(renderer, source) {
  const { width, height } = source.image;
  const make = () => {
    const t = new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
    return t;
  };
  const rt = [make(), make()];
  const quad = new FullScreenQuad(
    new THREE.ShaderMaterial({
      uniforms: { tOs: { value: source }, tPrev: { value: null }, decay: { value: new THREE.Vector3() } },
      vertexShader: VERT,
      fragmentShader: "uniform sampler2D tOs, tPrev; uniform vec3 decay; varying vec2 vUv; void main(){ vec3 c = texture2D(tOs, vUv).rgb; vec3 p = texture2D(tPrev, vUv).rgb * decay; gl_FragColor = vec4(max(c, p), 1.); }",
    }),
  );
  let i = 0;
  return {
    get texture() {
      return rt[i].texture;
    },
    render(dt, still) {
      dt = Math.min(dt, 0.25);
      const u = quad.material.uniforms;
      u.tPrev.value = rt[i].texture;
      i = 1 - i;
      // cada fósforo apaga no seu tempo: o verde demora mais
      const k = still ? 0 : 1;
      u.decay.value.set(Math.exp(-dt / 0.05) * k, Math.exp(-dt / 0.066) * k, Math.exp(-dt / 0.04) * k);
      renderer.setRenderTarget(rt[i]);
      quad.render(renderer);
      renderer.setRenderTarget(null);
    },
    dispose() {
      rt.forEach((t) => t.dispose());
    },
  };
}

function dirt() {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 768;
  const g = c.getContext("2d");
  g.fillStyle = "#000";
  g.fillRect(0, 0, 1024, 768);
  let s = 77;
  const r = () => ((s = (s * 16807) % 2147483647), s / 2147483647);
  g.globalCompositeOperation = "lighter";
  // verde: a passada de mão de quem limpou a tela com a manga, e dedos perto dos cantos
  for (let k = 0; k < 5; k++) {
    const cx = 200 + r() * 700;
    const cy = 900 + r() * 300;
    const rad = 500 + r() * 420;
    g.strokeStyle = `rgba(0,${40 + r() * 50},0,.16)`;
    g.lineWidth = 30 + r() * 70;
    g.beginPath();
    g.arc(cx, cy, rad, Math.PI * (1.15 + r() * 0.2), Math.PI * (1.6 + r() * 0.25));
    g.stroke();
  }
  for (let k = 0; k < 14; k++) {
    const x = r() < 0.5 ? r() * 220 : 800 + r() * 220;
    const y = 380 + r() * 380;
    const gr = g.createRadialGradient(x, y, 0, x, y, 16 + r() * 22);
    gr.addColorStop(0, "rgba(0,120,0,.5)");
    gr.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = gr;
    g.fillRect(x - 40, y - 40, 80, 80);
  }
  // pó acumulado nas bordas, mais embaixo
  for (const [x0, y0, x1, y1, a] of [[0, 768, 0, 610, 0.5], [0, 0, 0, 70, 0.22], [0, 0, 70, 0, 0.22], [1024, 0, 954, 0, 0.22]]) {
    const gr = g.createLinearGradient(x0, y0, x1, y1);
    gr.addColorStop(0, `rgba(0,0,255,${a})`);
    gr.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = gr;
    g.fillRect(0, 0, 1024, 768);
  }
  // vermelho: grãos de pó e uns fiapos
  for (let k = 0; k < 1500; k++) {
    const edge = r() < 0.4;
    const x = r() * 1024;
    const y = edge ? 768 - r() * r() * 300 : r() * 768;
    g.fillStyle = `rgba(${90 + r() * 165},0,0,${0.35 + r() * 0.6})`;
    const z = r() < 0.06 ? 1.6 + r() : 0.5 + r() * 0.8;
    g.fillRect(x, y, z, z);
  }
  g.lineWidth = 0.8;
  for (let k = 0; k < 16; k++) {
    const x = r() * 1024;
    const y = r() * 768;
    g.strokeStyle = `rgba(${130 + r() * 100},0,0,.7)`;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + (r() - 0.5) * 30, y + (r() - 0.5) * 30, x + (r() - 0.5) * 34, y + (r() - 0.5) * 34);
    g.stroke();
  }
  // a borda fica limpa: o vidro passa um pouco da moldura e a última linha não pode esticar
  g.globalCompositeOperation = "source-over";
  g.strokeStyle = "#000";
  g.lineWidth = 8;
  g.strokeRect(0, 0, 1024, 768);
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 4;
  return t;
}

const FRAG = /* glsl */ `
  uniform sampler2D tPhos, tSujo;
  uniform float time, power, flick, glitch, triads, lines, gain, burst, reflK, flash, gust, dim;
  uniform vec3 skyTop, skyLow, skyLamp;
  varying vec2 vUv; varying vec3 vW; varying vec3 vN;
  ${JANELA_GLSL}
  const float ZB = ${BACK.z.toFixed(3)}; const vec2 WC = vec2(${BACK.cx.toFixed(3)}, ${BACK.cy.toFixed(3)}); const vec2 WH = vec2(${BACK.hw.toFixed(3)}, ${BACK.hh.toFixed(3)});

  // a sala atrás de quem olha: parede dos fundos, a janela, e a sombra de quem está sentado
  vec3 atras(vec3 ro, vec3 rd){
    vec3 col = vec3(0.);
    if (rd.z > .001) {
      float t = (ZB - ro.z) / rd.z; vec3 q = ro + rd * t;
      vec2 p = (q.xy - WC) / WH;
      float dw = length(max(abs(p) - 1., 0.) * WH);
      float inRoom = step(abs(q.x), 2.7) * step(0., q.y) * step(q.y, 2.75);
      col = (vec3(.0045, .004, .0036) * (1. + flash * 26.) + skyLow * .1 * exp(-dw * 3.2)) * (.25 + .75 * inRoom);
      // moldura de madeira e peitoril
      vec2 a = abs(p);
      if (a.x < 1.16 && a.y < 1.11) col = vec3(.011, .009, .007) * (1. + flash * 30.) + skyLow * .07;
      if (a.x < 1. && a.y < 1.) col = janela(p, WH.y / WH.x, time, gust, flash, skyTop, skyLow, skyLamp, 3.);
    }
    // cabeça e ombros, entre o vidro e a janela
    vec3 hc = cameraPosition + vec3(0., -.035, .1);
    vec3 oc = hc - ro; float tc = max(dot(oc, rd), 0.); float dh = length(oc - rd * tc);
    float sil = smoothstep(.088, .125, dh);
    vec3 sc = cameraPosition + vec3(0., -.42, .16); oc = (sc - ro) * vec3(.42, 1., 1.); vec3 rs = normalize(rd * vec3(.42, 1., 1.));
    tc = max(dot(oc, rs), 0.); sil *= smoothstep(.2, .245, length(oc - rs * tc));
    return col * sil;
  }

  void main(){
    vec2 uv = vUv;
    vec2 ru = (uv - .5) / ${RAST.toFixed(3)} + .5;
    // ligar: a linha abre para os lados e depois para cima e para baixo
    float sx = smoothstep(0., .2, power); float sy = smoothstep(.1, .62, power); sy = max(sy * sy, .006);
    vec2 pu = vec2((ru.x - .5) / max(sx, .004) + .5, (ru.y - .5) / sy + .5);
    float hot = mix(min(1. / sy, 9.), 1., smoothstep(.3, .75, power));
    // tremor de linha e rasgo quando a luz cai
    float band = floor(pu.y * 26.); float tb = floor(time * 28.);
    pu.x += (h11(floor(pu.y * lines) + tb) - .5) * .0009 * flick;
    pu.x += glitch * (h21(vec2(band, tb)) - .5) * .05 * step(.55, h21(vec2(band * 1.7, tb + 3.)));
    vec2 d = pu - .5;
    float inR = smoothstep(.5, .497, abs(d.x)) * smoothstep(.5, .496, abs(d.y));
    float k = dot(d, d);
    vec3 c = vec3(texture2D(tPhos, pu + d * k * .0075).r, texture2D(tPhos, pu).g, texture2D(tPhos, pu - d * k * .0075).b) * inR;
    vec2 cu = clamp(pu, .004, .996);
    vec3 halo = textureLod(tPhos, cu, 3.).rgb * .26 + textureLod(tPhos, cu, 5.5).rgb * .22;
    halo *= smoothstep(.512, .492, abs(d.x)) * smoothstep(.512, .492, abs(d.y));
    float lum = dot(c, vec3(.3, .6, .1));
    // varredura: a linha engorda onde a imagem é mais clara
    float y = pu.y * lines; float fw = fwidth(y);
    float sd = .5 * (1. - smoothstep(.22, .5, fw)) * (1. - lum * .55);
    c *= 1. + sd * (cos(6.2832 * y) - .15);
    // máscara de fendas
    float mx = pu.x * triads; float fm = fwidth(mx);
    vec3 m = .5 + .5 * cos(6.2832 * (mx - vec3(0., .3333, .6667)));
    float slot = smoothstep(0., .16, abs(fract(pu.y * triads * .375 + floor(mx) * .5) - .5));
    float md = .7 * (1. - smoothstep(.2, .46, fm));
    c *= mix(vec3(1.), (m * 1.55 + .22) * mix(1., slot, .45), md);
    c = (c * hot + halo * .55) * gain;
    c += c * c * .3;
    float bar = fract(uv.y * .8 - time * .13);
    float fl = 1. + flick * (.014 * sin(time * 376.) + .012 * (h11(floor(time * 24.)) - .5)) - .06 * flick * smoothstep(0., .1, bar) * smoothstep(.3, .1, bar);
    c *= fl * (1. - glitch * .4) * smoothstep(0., .08, power) * dim;
    c *= vec3(.95, 1., 1.06);

    vec3 V = normalize(vW - cameraPosition); vec3 N = normalize(vN);
    vec3 R = reflect(V, N);
    float fres = .05 + .65 * pow(1. - max(dot(-V, N), 0.), 5.);
    vec3 sj = texture2D(tSujo, uv).rgb;
    vec3 refl = atras(vW, R);
    // a imagem refletida fica atrás do vidro, fora de foco: cinco amostras
    vec3 t1 = normalize(cross(R, vec3(0., 1., 0.))); vec3 t2 = cross(R, t1);
    for (int i = 0; i < 4; i++) { float a = .6 + float(i) * 1.5708; refl += atras(vW, normalize(R + (t1 * cos(a) + t2 * sin(a)) * .004)); }
    refl *= .2;
    float haze = sj.g + sj.b * .8;
    vec3 col = vec3(.0065, .0075, .008) + c;
    col += refl * fres * reflK * (1. - haze * .45);
    // a gordura e o pó espalham a luz da janela e a da própria tela
    vec3 amb = skyLow * .16 * reflK * (1. + flash * 9.) + halo * gain * .12;
    col += amb * haze * .14 + amb * sj.r * (.16 + sj.b * 1.6);
    col += burst * vec3(.9, 1., 1.05) * 3.2;
    gl_FragColor = vec4(col, 1.);
  }`;

export function createGlass(phos) {
  const geo = new THREE.PlaneGeometry(GW + 0.014, GH + 0.014, 56, 42);
  const p = geo.attributes.position;
  const n = geo.attributes.normal;
  const uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    p.setZ(i, glassZ(x, y));
    const v = new THREE.Vector3(x, y, Math.sqrt(CURVE * CURVE - x * x - y * y)).normalize();
    n.setXYZ(i, v.x, v.y, v.z);
    uv.setXY(i, x / GW + 0.5, y / GH + 0.5);
  }
  const u = {
    tPhos: { value: phos.texture },
    tSujo: { value: dirt() },
    time: { value: 0 },
    power: { value: 0 },
    flick: { value: 1 },
    glitch: { value: 0 },
    triads: { value: 300 },
    lines: { value: 240 },
    gain: { value: 1.22 },
    burst: { value: 0 },
    reflK: { value: 1 },
    flash: { value: 0 },
    gust: { value: 0 },
    dim: { value: 1 },
    skyTop: { value: new THREE.Vector3() },
    skyLow: { value: new THREE.Vector3() },
    skyLamp: { value: new THREE.Vector3() },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms: u,
    vertexShader: "varying vec2 vUv; varying vec3 vW; varying vec3 vN; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }",
    fragmentShader: FRAG,
  });
  const mesh = new THREE.Mesh(geo, mat);
  return { mesh, u };
}

/** Ponto do sistema (px) → ponto do vidro, no espaço do monitor. */
export function osToGlass(x, y, OSW, OSH, out = new THREE.Vector3()) {
  const u = (x / OSW - 0.5) * RAST;
  const v = (0.5 - y / OSH) * RAST;
  return out.set(u * GW, v * GH, glassZ(u * GW, v * GH));
}
/** uv do vidro → ponto do sistema (px), ou null fora da varredura. */
export function uvToOs(uv, OSW, OSH) {
  const x = ((uv.x - 0.5) / RAST + 0.5) * OSW;
  const y = (0.5 - (uv.y - 0.5) / RAST) * OSH;
  return { x, y, inside: x >= 0 && x <= OSW && y >= 0 && y <= OSH };
}
