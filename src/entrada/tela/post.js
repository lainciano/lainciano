// Cadeia de imagem (no molde da antessala-hd): cena com profundidade → lente (foco curto +
// borrão radial do mergulho) → bloom → acabamento (aberração, vinheta, grão, estouro) → tom.
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { Pass, FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";

const VERT = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }";

const lens = /* glsl */ `
  uniform sampler2D tColor, tDepth; uniform float aperture, focus, near, far, aspect, zoom, maxc; uniform vec2 px, center; varying vec2 vUv;
  float dist(vec2 uv){ float z = texture2D(tDepth, uv).x * 2. - 1.; return 2. * near * far / (far + near - z * (far - near)); }
  float coc(float d){ return min(maxc, aperture * abs(d - focus) / max(d, .05)); }
  void main(){
    vec2 vel = (vUv - center) * zoom;
    float l = length(vel * vec2(aspect, 1.));
    float here = dist(vUv); float r = coc(here);
    vec3 c = texture2D(tColor, vUv).rgb;
    if (l < px.y && r < px.y) { gl_FragColor = vec4(c, 1.); return; }
    float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
    float total = 1.;
    for (int i = 0; i < 32; i++) {
      float f = float(i) + j;
      vec2 o = -vel * (f / 32.);
      float a = f * 2.39996; float rr = sqrt(f / 32.);
      o += vec2(cos(a) / aspect, sin(a)) * rr * r;
      vec2 uv = vUv + o;
      // o que está nítido e na frente não vaza para o fundo
      float d = dist(uv); float k = d < here - .03 ? clamp(coc(d) / max(r, px.y) + step(px.y, l), 0., 1.) : 1.;
      c += texture2D(tColor, uv).rgb * k; total += k;
    }
    gl_FragColor = vec4(c / total, 1.);
  }`;

class ScenePass extends Pass {
  constructor(scene, camera, samples) {
    super();
    this.scene = scene;
    this.camera = camera;
    this.color = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples, depthTexture: new THREE.DepthTexture(1, 1) });
    this.lens = new FullScreenQuad(
      new THREE.ShaderMaterial({
        uniforms: { tColor: { value: this.color.texture }, tDepth: { value: this.color.depthTexture }, aperture: { value: 0.02 }, focus: { value: 0.56 }, near: { value: 0.01 }, far: { value: 30 }, aspect: { value: 1 }, zoom: { value: 0 }, maxc: { value: 0.022 }, px: { value: new THREE.Vector2() }, center: { value: new THREE.Vector2(0.5, 0.5) } },
        vertexShader: VERT,
        fragmentShader: lens,
      }),
    );
  }
  setSize(w, h) {
    this.color.setSize(w, h);
    const u = this.lens.material.uniforms;
    u.px.value.set(1 / w, 1 / h);
    u.aspect.value = w / h;
  }
  render(renderer, writeBuffer) {
    const u = this.lens.material.uniforms;
    u.near.value = this.camera.near;
    u.far.value = this.camera.far;
    renderer.setRenderTarget(this.color);
    renderer.render(this.scene, this.camera);
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.lens.render(renderer);
  }
}

const grade = {
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, ab: { value: 0.012 }, vig: { value: 0.62 }, grain: { value: 0.035 }, burst: { value: 0 }, fade: { value: 1 }, aspect: { value: 1 } },
  vertexShader: VERT,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float time, ab, vig, grain, burst, fade, aspect; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main(){
      vec2 d = vUv - .5; float r2 = dot(d, d);
      vec3 c = vec3(texture2D(tDiffuse, vUv - d * r2 * ab).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv + d * r2 * ab).b);
      float r = length(d * vec2(min(aspect, 1.6) / 1.6 + .25, 1.));
      c *= 1. - vig * smoothstep(.28, .82, r);
      float g = h(floor(gl_FragCoord.xy / 1.5) + fract(time) * 61.) - .5;
      c += g * grain * (.35 + dot(c, vec3(.33)));
      c = mix(c, vec3(2.2, 2.3, 2.4), burst);
      gl_FragColor = vec4(max(c, 0.) * fade, 1.);
    }`,
};

export function createPost(renderer, scene, camera, { samples = 4 } = {}) {
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType }));
  const world = new ScenePass(scene, camera, samples);
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.36, 0.7, 0.92);
  const look = new ShaderPass(grade);
  composer.addPass(world);
  composer.addPass(bloom);
  composer.addPass(look);
  composer.addPass(new OutputPass());
  return {
    lens: world.lens.material.uniforms,
    look: look.uniforms,
    bloom,
    setSize(w, h, dpr) {
      composer.setPixelRatio(dpr);
      composer.setSize(w, h);
      look.uniforms.aspect.value = w / h;
    },
    render: () => composer.render(),
  };
}
