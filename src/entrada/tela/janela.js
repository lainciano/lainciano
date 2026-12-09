// A janela com chuva, em GLSL, usada duas vezes: refletida no vidro do monitor (a que fica
// atrás de quem olha) e na parede do saguão (a que aparece quando a câmera recua).
export const HOURS = {
  noite: { id: 0, top: [0.014, 0.028, 0.072], low: [0.085, 0.14, 0.28], lamp: [1.0, 0.52, 0.18], refl: 1.0, key: "#6f93d6", keyK: 1.0 },
  entardecer: { id: 1, top: [0.12, 0.1, 0.19], low: [0.62, 0.3, 0.13], lamp: [0.5, 0.28, 0.1], refl: 0.62, key: "#ff9a55", keyK: 1.5 },
  dia: { id: 2, top: [0.34, 0.39, 0.45], low: [0.56, 0.6, 0.62], lamp: [0, 0, 0], refl: 0.42, key: "#cfd8e2", keyK: 2.2 },
};
/** Mesma regra do jogo (`windowLightAt`). */
export const hourNow = (h = new Date().getHours()) => (h >= 6 && h < 17 ? "dia" : h >= 17 && h < 19 ? "entardecer" : "noite");

export const JANELA_GLSL = /* glsl */ `
  float h11(float p){ return fract(sin(p * 127.1) * 43758.5453); }
  float h21(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
  float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }

  // gotas: as paradas e as que descem aos trancos, com rastro. xy = desvio da lente, z = máscara
  vec3 gotas(vec2 uv, float t){
    vec3 acc = vec3(0.);
    for (int i = 0; i < 3; i++) {
      float l = float(i);
      vec2 sc = vec2(6. + l * 6., 2.4 + l * 2.3);
      vec2 g = uv * sc + l * 17.3;
      float col = floor(g.x);
      float runs = step(.48, h21(vec2(col, l + 3.)));
      float tt = t * (.06 + h21(vec2(col, l)) * .2) + h21(vec2(col, l + 9.)) * 10.;
      float slip = floor(tt) + smoothstep(0., .3, fract(tt));
      g.y += slip * runs * (1.5 + l);
      vec2 id = floor(g); vec2 f = fract(g) - .5;
      float on = step(.6 - runs * .22, h21(id + l * 7.));
      vec2 c = vec2((h21(id + .3) - .5) * .5 + sin(g.y * 4. + col) * .05 * runs, (h21(id + .7) - .5) * .5);
      float rad = .09 + h21(id + 1.7) * .14;
      vec2 q = (f - c) * vec2(1., sc.x / sc.y * (1. - .28 * runs));
      float d = length(q);
      float m = on * smoothstep(rad, rad * .5, d);
      acc.xy += q / rad * m;
      float tr = on * runs * smoothstep(rad * .5, 0., abs(f.x - c.x + sin(g.y * 31.) * .012)) * step(c.y, f.y) * (1. - smoothstep(c.y, .5, f.y) * .85);
      acc.z += m + tr * .4;
      acc.x += tr * sin(g.y * 43.) * .2;
    }
    return acc;
  }

  // o que há lá fora: céu da hora, poste, o prédio da frente, a chuva caindo
  vec3 fora(vec2 s, float asp, float t, float flash, vec3 top, vec3 low, vec3 lamp){
    float g = clamp(s.y / asp * .5 + .5, 0., 1.);
    vec3 c = mix(low, top, pow(g, .7));
    float roof = -.5 * asp + .12 * step(.15, s.x) - .2 * step(.62, s.x) + .05 * step(s.x, -.55);
    float predio = smoothstep(.012, -.012, s.y - roof);
    c *= 1. - predio * .78;
    vec2 jl = (s - vec2(-.32, -.74 * asp)) / vec2(.07, .1);
    c += lamp * .5 * step(max(abs(jl.x), abs(jl.y)), 1.) * predio;
    vec2 L = vec2(.46, -.42 * asp); float dl = length(s - L);
    c += lamp * (exp(-dl * dl * 26.) * 2.4 + exp(-dl * 2.6) * .3);
    float st = pow(n2(vec2(s.x * 42. + s.y * 6., s.y * 3. + t * 12.)), 9.);
    c += (low * 1.2 + lamp * exp(-dl * 1.6) * 2.5) * st * 1.6;
    c += flash * vec3(.7, .82, 1.) * (1.1 + .7 * n2(s * 1.7 + t * 3.));
    return c;
  }

  // p em [-1,1]² dentro da moldura; asp = altura/largura
  vec3 janela(vec2 p, float asp, float t, float gust, float flash, vec3 top, vec3 low, vec3 lamp, float seed){
    vec2 q = vec2(p.x, p.y * asp);
    vec3 d = gotas(q * 1.15 + seed, t);
    vec3 c = fora(q + d.xy * .16, asp, t, flash, top, low, lamp);
    c = mix(c, fora(q - d.xy * .55 + vec2(0., .35), asp, t, flash, top, low, lamp) * 1.25 + low * .12, clamp(d.z, 0., 1.) * .85);
    // embaçado embaixo, onde o vidro é mais frio
    c = mix(c, low * 1.05 + lamp * .04, .32 * smoothstep(.1, -1., p.y) * (1. - clamp(d.z, 0., 1.)));
    // travessas
    float dV = abs(q.x); float dH = min(abs(q.y - asp / 3.), abs(q.y + asp / 3.));
    float dB = min(1. - abs(p.x), (1. - abs(p.y)) * asp);
    float bar = max(smoothstep(.045, .03, min(dV, dH)), smoothstep(.075, .055, dB));
    c = mix(c, vec3(.004, .0045, .006) + (low * .04 + flash * .05), bar);
    // cortina de renda: cobre um lado, as pregas andam com a rajada
    float v = (1. - p.y) * .5;
    float edge = -.28 + gust * .42 * v * v + sin(t * 1.15 - v * 3.4 + seed) * .05 * v * v + sin(t * 2.7 - v * 7.) * .012 * v;
    float cu = (p.x + 1.1) / max(edge + 1.1, .05);
    float hem = .955 + .02 * sin(cu * 37. + seed) - gust * .05 * cu;
    float in_ = smoothstep(edge + .012, edge - .012, p.x) * step(v, hem);
    float fold = sin(cu * 23. + sin(cu * 9. + seed) * 2.2 + gust * v * 2.4 + sin(t * .8 + v * 3.) * .5 * v);
    float renda = smoothstep(.55, .9, sin(cu * 150.) * sin(v * 210. + fold));
    float tr = .2 + .14 * fold + .22 * renda;
    vec3 veu = (mix(low, top, .35) + lamp * .1 + flash * vec3(.7, .82, 1.) * .8) * tr * (1. - bar * .55) * 1.5;
    veu *= 1. - .5 * smoothstep(.75, 1., v);
    return mix(c, veu, in_ * .9);
  }
`;
