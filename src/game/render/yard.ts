import type * as THREE from "three";

/**
 * O pátio visto da janela, como na prova B (`antessala-hd/scene.js:194–230`): o céu, a mata, o poste de sódio e a chuva num
 * `ShaderMaterial` sem névoa e sem luz. `hora`: 0 noite, 1 entardecer, 2 dia. `gain` segura o lá fora abaixo do limiar do
 * bloom. O tempo corre sozinho (`onBeforeRender`), então o material serve igual na cena e no pacote pré-montado da entrada.
 */
export const YARD_FRAG = /* glsl */ `uniform float time, flash, hora, gain; varying vec2 vUv;
float h(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
void main(){ vec2 p = vUv;
  vec3 c = mix(vec3(.012,.019,.034), vec3(.072,.112,.19), smoothstep(.1, 1., p.y));
  c *= .72 + n(p * vec2(3., 6.) + vec2(time * .02, 0.)) * .6;
  float tree = .26 + n(vec2(p.x * 9., 1.)) * .18 + n(vec2(p.x * 38., 3.)) * .07;
  c = mix(c, vec3(.002,.004,.006), smoothstep(.012, -.012, p.y - tree));
  c = mix(c, vec3(.018,.028,.042), smoothstep(.17, .12, p.y) * (.5 + n(p * vec2(8., 60.) + time * .2)));
  c += vec3(1.3,.62,.16) * smoothstep(.016, .0, length((p - vec2(.7, .3)) * vec2(1., 1.2)));
  c += vec3(.5,.22,.05) * smoothstep(.12, .0, length((p - vec2(.7, .3)) * vec2(1.4, 1.))) * .12;
  vec2 q = vec2((p.x + p.y * .09) * 100., p.y * 3.2 + time * 4.6);
  c += vec3(.034,.05,.074) * smoothstep(.14, .0, abs(fract(q.x) - .5)) * smoothstep(.55, .95, n(vec2(floor(q.x) * 7.3, q.y * 1.4))) * (1. + flash * 6.);
  c += vec3(.55,.68,.95) * flash * (.35 + step(tree, p.y) * .65);
  if (hora > .5) {
    bool day = hora > 1.5;
    vec3 s = day ? mix(vec3(1.5,1.62,1.45), vec3(.72,.98,1.3), smoothstep(.3, 1., p.y)) : mix(vec3(1.5,.55,.16), vec3(.16,.14,.3), smoothstep(.2, .95, p.y));
    s *= .86 + n(p * vec2(2.5, 5.) + vec2(time * .015, 0.)) * .3;
    float far = .4 + n(vec2(p.x * 6., 7.)) * .16 + n(vec2(p.x * 23. + sin(time * .6) * .06, 9.)) * .06;
    s = mix(s, day ? vec3(.42,.6,.38) : vec3(.12,.05,.05), smoothstep(.012, -.012, p.y - far));
    vec2 w = p * vec2(30., 40.) + vec2(sin(time * .8) * .25, 0.); float leaf = n(w) * .5 + n(mat2(.8,.6,-.6,.8) * w * 2.7) * .33 + n(mat2(.6,-.8,.8,.6) * w * 6.3) * .17;
    s = mix(s, day ? mix(vec3(.07,.17,.03), vec3(.5,.82,.2), leaf) : mix(vec3(.01,.008,.006), vec3(.1,.05,.015), leaf), smoothstep(.015, -.015, p.y - tree - leaf * .07));
    c = s;
  }
  gl_FragColor = vec4(c * gain, 1.); }`;

export function createYardMaterial(T: typeof THREE, hora: number): THREE.ShaderMaterial {
  const material = new T.ShaderMaterial({
    uniforms: { time: { value: 0 }, flash: { value: 0 }, hora: { value: hora }, gain: { value: 0.9 } },
    vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }",
    fragmentShader: YARD_FRAG,
  });
  material.userData.yard = hora;
  material.onBeforeRender = () => {
    material.uniforms.time.value = performance.now() / 1000;
  };
  return material;
}
