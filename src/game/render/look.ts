import type * as THREE from "three";
import { adaptiveScale, INITIAL_SCALE, LEVELS, pickLevel, targetFormat, targetSize, type Caps, type Level, type ScaleState } from "../runtime/level";
import { AO_BLUR_FS, AO_FS, DOWN_FS, FINAL_FS, FULLSCREEN_VS, UP_FS } from "./look.glsl";
import { GRADE, gradeFor, type Mood } from "./tone";

/**
 * Cadeia de quadro da alta fidelidade (spec do transplante §5), a mesma para jogo, cutscene, laboratório e foto:
 * cena (meio-float quando dá, MSAA do nível, profundidade em textura) → oclusão de contato em meia resolução com
 * borrão que respeita profundidade (se o nível tiver) → brilho em pirâmide de 5 níveis (se tiver) → composição:
 * oclusão, brilho, exposição, curva de Uchimura, tinta por faixa tonal, grão, fade e saída sRGB, direto na tela.
 * Neblina, exposição adaptativa, exterior rebaixado e o modo ruptura vêm no T2/T3.
 */

export type LookInfo = {
  level: Level;
  software: boolean;
  scale: number;
  target: { width: number; height: number };
  halfFloat: boolean;
  samples: number;
  liveTargets: number;
};

export type Look = {
  resize(canvasW: number, canvasH: number): void;
  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, t: number, frameMs: number): { sceneCalls: number; sceneTriangles: number };
  compile(scene: THREE.Scene, camera: THREE.Camera): Promise<void>;
  setLevel(level: Level): void;
  setFade(v: number): void;
  setExposure(v: number): void;
  /** Clima da graduação (E5: "lembranca" na viagem pelo diário; `null` volta ao de sempre). */
  setMood(mood: Mood): void;
  info(): LookInfo;
  dispose(): void;
};

export function readCaps(renderer: THREE.WebGLRenderer, coarse: boolean): Caps {
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const dbg = gl.getExtension("WEBGL_debug_renderer_info") as { UNMASKED_RENDERER_WEBGL: number } | null;
  const name = String(dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  const halfFloatTarget = renderer.extensions.has("EXT_color_buffer_float") || renderer.extensions.has("EXT_color_buffer_half_float");
  return { renderer: name, halfFloatTarget, coarse, maxSamples: renderer.capabilities.maxSamples ?? 0 };
}

const BLOOM_LEVELS = 5;

export function createLook(three: typeof THREE, renderer: THREE.WebGLRenderer, o: { coarse: boolean; forced: Level | null }): Look {
  const caps = readCaps(renderer, o.coarse);
  const picked = pickLevel(caps, o.forced);
  let level = picked.level;
  let scaleState: ScaleState = INITIAL_SCALE;
  let canvas = { w: 2, h: 2 };
  let size = { width: 2, height: 2 };
  let disposed = false;
  let frame = 0;
  let fade = 1;
  let exposure: number = GRADE.exposure;

  // Triângulo que cobre a tela e um passe por shader.
  const tri = new three.BufferGeometry();
  tri.setAttribute("position", new three.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  tri.setAttribute("uv", new three.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
  const passCamera = new three.Camera();
  const materials: THREE.ShaderMaterial[] = [];
  const pass = (fs: string, uniforms: Record<string, THREE.IUniform>, extra: THREE.ShaderMaterialParameters = {}) => {
    const mat = new three.ShaderMaterial({ vertexShader: FULLSCREEN_VS, fragmentShader: fs, uniforms, depthTest: false, depthWrite: false, ...extra });
    materials.push(mat);
    const mesh = new three.Mesh(tri, mat);
    mesh.frustumCulled = false;
    return { mesh, u: uniforms };
  };
  const white = new three.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  white.needsUpdate = true;
  const black = new three.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  black.needsUpdate = true;

  const ao = pass(AO_FS, { tDepth: { value: null }, uProj: { value: new three.Matrix4() }, uProjInv: { value: new three.Matrix4() }, uRes: { value: new three.Vector2() }, uRadius: { value: GRADE.aoRadius }, uFrame: { value: 0 } });
  const blur = pass(AO_BLUR_FS, { tAO: { value: null }, uDir: { value: new three.Vector2() } });
  const down = pass(DOWN_FS, { tSrc: { value: null }, uTexel: { value: new three.Vector2() }, uThresh: { value: 0 } });
  const up = pass(UP_FS, { tSrc: { value: null }, uTexel: { value: new three.Vector2() } }, { blending: three.CustomBlending, blendEquation: three.AddEquation, blendSrc: three.OneFactor, blendDst: three.OneFactor });
  const final = pass(FINAL_FS, {
    tColor: { value: null },
    tAO: { value: white },
    tBloom: { value: black },
    uAO: { value: GRADE.aoStrength },
    uBloom: { value: GRADE.bloom },
    uExposure: { value: exposure },
    uGrain: { value: GRADE.grain },
    uSeed: { value: 0 },
    uFade: { value: 1 },
    uShadowTint: { value: new three.Vector3(...GRADE.shadowTint) },
    uHighTint: { value: new three.Vector3(...GRADE.highlightTint) },
  });

  let main: THREE.WebGLRenderTarget | null = null;
  let aoA: THREE.WebGLRenderTarget | null = null;
  let aoB: THREE.WebGLRenderTarget | null = null;
  let mips: THREE.WebGLRenderTarget[] = [];
  let format = targetFormat(caps, level);
  const live = new Set<THREE.WebGLRenderTarget>();
  const make = (w: number, h: number, opts: THREE.RenderTargetOptions) => {
    const t = new three.WebGLRenderTarget(w, h, { minFilter: three.LinearFilter, magFilter: three.LinearFilter, depthBuffer: false, ...opts });
    live.add(t);
    return t;
  };
  const freeTargets = () => {
    for (const t of live) t.dispose();
    live.clear();
    main = aoA = aoB = null;
    mips = [];
  };

  const rebuild = () => {
    freeTargets();
    if (disposed) return;
    format = targetFormat(caps, level);
    size = targetSize(level, canvas.w, canvas.h, scaleState.scale);
    const type = format.halfFloat ? three.HalfFloatType : three.UnsignedByteType;
    const depthTexture = new three.DepthTexture(size.width, size.height, three.UnsignedIntType);
    depthTexture.minFilter = three.NearestFilter;
    depthTexture.magFilter = three.NearestFilter;
    main = make(size.width, size.height, { type, depthBuffer: true, samples: format.samples, depthTexture });
    const L = LEVELS[level];
    if (L.ao) {
      const aw = Math.max(2, Math.ceil(size.width / 2));
      const ah = Math.max(2, Math.ceil(size.height / 2));
      aoA = make(aw, ah, { type });
      aoB = make(aw, ah, { type });
    }
    if (L.bloom) {
      let w = size.width;
      let h = size.height;
      for (let i = 0; i < BLOOM_LEVELS; i++) {
        w = Math.max(2, Math.ceil(w / 2));
        h = Math.max(2, Math.ceil(h / 2));
        mips.push(make(w, h, { type }));
      }
    }
  };

  const draw = (p: { mesh: THREE.Mesh }, target: THREE.WebGLRenderTarget | null) => {
    renderer.setRenderTarget(target);
    renderer.render(p.mesh, passCamera);
  };

  return {
    resize(w, h) {
      canvas = { w: Math.max(2, Math.round(w)), h: Math.max(2, Math.round(h)) };
      rebuild();
    },
    render(scene, camera, t, frameMs) {
      if (disposed || !main) return { sceneCalls: 0, sceneTriangles: 0 };
      const before = scaleState.scale;
      scaleState = adaptiveScale(scaleState, frameMs, LEVELS[level].frameMs);
      if (scaleState.scale !== before) rebuild();
      const target = main as THREE.WebGLRenderTarget;
      const c0 = renderer.info.render.calls;
      const t0 = renderer.info.render.triangles;
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      const sceneCalls = renderer.info.render.calls - c0;
      const sceneTriangles = renderer.info.render.triangles - t0;

      if (aoA && aoB && target.depthTexture) {
        ao.u.tDepth.value = target.depthTexture;
        (ao.u.uProj.value as THREE.Matrix4).copy(camera.projectionMatrix);
        (ao.u.uProjInv.value as THREE.Matrix4).copy(camera.projectionMatrixInverse);
        (ao.u.uRes.value as THREE.Vector2).set(aoA.width, aoA.height);
        ao.u.uFrame.value = frame % 64;
        draw(ao, aoA);
        blur.u.tAO.value = aoA.texture;
        (blur.u.uDir.value as THREE.Vector2).set(1 / aoA.width, 0);
        draw(blur, aoB);
        blur.u.tAO.value = aoB.texture;
        (blur.u.uDir.value as THREE.Vector2).set(0, 1 / aoA.height);
        draw(blur, aoA);
        final.u.tAO.value = aoA.texture;
      } else final.u.tAO.value = white;

      if (mips.length > 0) {
        let prev: THREE.WebGLRenderTarget = target;
        mips.forEach((m, i) => {
          down.u.tSrc.value = prev.texture;
          (down.u.uTexel.value as THREE.Vector2).set(1 / prev.width, 1 / prev.height);
          down.u.uThresh.value = i === 0 ? GRADE.bloomThreshold : 0;
          draw(down, m);
          prev = m;
        });
        const autoClear = renderer.autoClear;
        renderer.autoClear = false;
        for (let i = mips.length - 1; i > 0; i--) {
          up.u.tSrc.value = mips[i].texture;
          (up.u.uTexel.value as THREE.Vector2).set(1 / mips[i].width, 1 / mips[i].height);
          draw(up, mips[i - 1]);
        }
        renderer.autoClear = autoClear;
        final.u.tBloom.value = mips[0].texture;
        final.u.uBloom.value = GRADE.bloom;
      } else {
        final.u.tBloom.value = black;
        final.u.uBloom.value = 0;
      }

      final.u.tColor.value = target.texture;
      final.u.uExposure.value = exposure;
      final.u.uFade.value = fade;
      final.u.uSeed.value = (t * 7.3) % 17;
      draw(final, null);
      frame += 1;
      return { sceneCalls, sceneTriangles };
    },
    async compile(scene, camera) {
      if (disposed || !main) return;
      renderer.setRenderTarget(main);
      const a = renderer.compileAsync(scene, camera);
      renderer.setRenderTarget(null);
      const passScene = new three.Scene();
      for (const p of [ao, blur, down, up, final]) passScene.add(p.mesh.clone());
      await Promise.all([a, renderer.compileAsync(passScene, passCamera)]);
    },
    setLevel(l) {
      if (l === level) return;
      level = l;
      scaleState = INITIAL_SCALE;
      rebuild();
    },
    setFade(v) {
      fade = Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 1;
    },
    setExposure(v) {
      if (Number.isFinite(v) && v > 0) exposure = v;
    },
    setMood(mood) {
      const g = gradeFor(mood);
      exposure = g.exposure;
      final.u.uGrain.value = g.grain;
      (final.u.uShadowTint.value as THREE.Vector3).set(g.shadowTint[0], g.shadowTint[1], g.shadowTint[2]);
      (final.u.uHighTint.value as THREE.Vector3).set(g.highlightTint[0], g.highlightTint[1], g.highlightTint[2]);
    },
    info: () => ({ level, software: picked.software, scale: scaleState.scale, target: { ...size }, halfFloat: format.halfFloat, samples: format.samples, liveTargets: live.size }),
    dispose() {
      if (disposed) return;
      disposed = true;
      freeTargets();
      for (const m of materials) m.dispose();
      tri.dispose();
      white.dispose();
      black.dispose();
    },
  };
}
