import type * as THREE from "three";
import { adaptiveScale, INITIAL_SCALE, LEVELS, pickLevel, targetFormat, targetSize, type Caps, type Level, type ScaleState } from "../runtime/level";
import { AO_BLUR_FS, AO_FS, DOWN_FS, FINAL_FS, FULLSCREEN_VS, UP_FS } from "./look.glsl";
import { exposureGoal, stepExposure, type ExposureState } from "./exposure";
import { GRADE, gradeFor, type Mood } from "./tone";
import { fogFragment, packFog, type FogSpec } from "./fog";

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
  /** Exposição por plano (prova B2): multiplicador do close (`null` = andar) e o escuro (o olho abre 1,9× devagar). */
  setExposureGoal(o: Partial<ExposureState>): void;
  /** Volumes de névoa da sala (M1); `null` = sem névoa. */
  setFog(spec: FogSpec | null): void;
  /** Peso atual dos grupos de luz A e B (a névoa acompanha a lâmpada que pisca e o luar). */
  setFogWeights(a: number, b: number): void;
  /** Clima da graduação (E5: "lembranca" na viagem pelo diário; `null` volta ao de sempre). */
  setMood(mood: Mood): void;
  /** Foto de referência (`?shot=`): prende o que varia por quadro (tempo da poeira e do grão, quadro do dither e da névoa, escala adaptativa). */
  setStill(on: boolean): void;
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
  let still = false;
  let fade = 1;
  let exposure: number = GRADE.exposure;
  let baseExposure: number = GRADE.exposure;
  const expState: ExposureState = { focus: null, dark: false };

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
    tVol: { value: null },
    uVolPx: { value: new three.Vector2(1, 1) },
    uPx: { value: new three.Vector2(1, 1) },
    uVolOn: { value: 0 },
    uFilm: { value: 1 },
  });

  // Névoa volumétrica (M1): marcha em meia resolução com histórico reprojetado. Os uniformes são do passe atual.
  let fogSpec: FogSpec | null = null;
  const fogWeights = { A: 1, B: 1 };
  const v3s = (n: number) => Array.from({ length: n }, () => new three.Vector3());
  const v2s = (n: number) => Array.from({ length: n }, () => new three.Vector2());
  const fogU: Record<string, THREE.IUniform> = {
    tDepth: { value: null },
    tHistory: { value: null },
    uInvProj: { value: new three.Matrix4() },
    uCamWorld: { value: new three.Matrix4() },
    prevVP: { value: new three.Matrix4() },
    uCamPos: { value: new three.Vector3() },
    uTime: { value: 0 },
    uFrame: { value: 0 },
    uBlend: { value: 0 },
    uDust: { value: 1 },
    uReach: { value: 5.5 },
    uAmbient: { value: new three.Vector3() },
    uCones: { value: 0 },
    uBeams: { value: 0 },
    uConeAt: { value: v3s(2) },
    uConeDir: { value: v3s(2) },
    uConeColor: { value: v3s(2) },
    uConeMin: { value: v3s(2) },
    uConeMax: { value: v3s(2) },
    uConeCos: { value: v2s(2) },
    uConeBlock: { value: [0, 0] },
    uBeamDir: { value: v3s(2) },
    uBeamColor: { value: v3s(2) },
    uBeamPlane: { value: v2s(2) },
    uBeamBars: { value: v2s(2) },
    uBeamRect: { value: [new three.Vector4(), new three.Vector4()] },
    uFlashAt: { value: new three.Vector3() },
    uFlashDir: { value: new three.Vector3(0, -1, 0) },
    uFlashColor: { value: new three.Vector3() },
    uFlashCos: { value: new three.Vector2(1, 1) },
  };
  let fogPass: { mesh: THREE.Mesh; u: Record<string, THREE.IUniform> } | null = null;
  let fogSteps = 0;
  let vol: THREE.WebGLRenderTarget[] = [];
  let volI = 0;
  let fogCut = true;
  const vp = new three.Matrix4();
  const ensureFogPass = () => {
    const steps = fogSpec ? LEVELS[level].fog : 0;
    if (steps === fogSteps && (fogPass !== null) === steps > 0) return;
    if (fogPass) {
      (fogPass.mesh.material as THREE.ShaderMaterial).dispose();
      fogPass = null;
    }
    fogSteps = steps;
    const fs = fogFragment(steps);
    if (fs) fogPass = pass(fs, fogU);
    fogCut = true;
  };
  const writeFog = () => {
    const p = packFog(fogSpec, fogWeights);
    const set3 = (arr: THREE.Vector3[], flat: number[]) => arr.forEach((v, i) => v.set(flat[i * 3], flat[i * 3 + 1], flat[i * 3 + 2]));
    const set2 = (arr: THREE.Vector2[], flat: number[]) => arr.forEach((v, i) => v.set(flat[i * 2], flat[i * 2 + 1]));
    fogU.uCones.value = p.coneCount;
    fogU.uBeams.value = p.beamCount;
    set3(fogU.uConeAt.value, p.coneAt);
    set3(fogU.uConeDir.value, p.coneDir);
    set3(fogU.uConeColor.value, p.coneColor);
    set3(fogU.uConeMin.value, p.coneBlockMin);
    set3(fogU.uConeMax.value, p.coneBlockMax);
    set2(fogU.uConeCos.value, p.coneCos);
    fogU.uConeBlock.value = p.coneHasBlock;
    set3(fogU.uBeamDir.value, p.beamDir);
    set3(fogU.uBeamColor.value, p.beamColor);
    set2(fogU.uBeamPlane.value, p.beamPlane);
    set2(fogU.uBeamBars.value, p.beamBars);
    (fogU.uBeamRect.value as THREE.Vector4[]).forEach((v, i) => v.set(p.beamRect[i * 4], p.beamRect[i * 4 + 1], p.beamRect[i * 4 + 2], p.beamRect[i * 4 + 3]));
    fogU.uDust.value = p.dust;
    fogU.uReach.value = p.reach;
    (fogU.uAmbient.value as THREE.Vector3).set(p.ambient[0], p.ambient[1], p.ambient[2]);
  };
  /** A lanterna: a SpotLight marcada `userData.fog` (a da mão); procurada uma vez por cena. */
  let flash: THREE.SpotLight | null = null;
  let flashScene: THREE.Scene | null = null;
  const flashPos = new three.Vector3();
  const flashTo = new three.Vector3();
  const writeFlash = (scene: THREE.Scene) => {
    if (flashScene !== scene || (flash && !flash.parent)) {
      flashScene = scene;
      flash = null;
      scene.traverse((o) => {
        if (!flash && (o as THREE.SpotLight).isSpotLight && o.userData.fog === true) flash = o as THREE.SpotLight;
      });
    }
    const f = flash as THREE.SpotLight | null;
    const on = f && f.visible && f.intensity > 0;
    if (!f || !on) {
      (fogU.uFlashColor.value as THREE.Vector3).set(0, 0, 0);
      return;
    }
    f.getWorldPosition(flashPos);
    f.target.getWorldPosition(flashTo);
    (fogU.uFlashAt.value as THREE.Vector3).copy(flashPos);
    (fogU.uFlashDir.value as THREE.Vector3).copy(flashTo.sub(flashPos).normalize());
    (fogU.uFlashCos.value as THREE.Vector2).set(Math.cos(f.angle), Math.cos(f.angle * (1 - f.penumbra)));
    const k = Math.min(1, f.intensity / 40) * 0.55;
    (fogU.uFlashColor.value as THREE.Vector3).set(f.color.r * k, f.color.g * k, f.color.b * k);
  };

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
    vol = [];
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
    if (L.fog > 0) {
      const vw = Math.max(2, size.width >> 1);
      const vh = Math.max(2, size.height >> 1);
      vol = [make(vw, vh, { type }), make(vw, vh, { type })];
      (final.u.uVolPx.value as THREE.Vector2).set(1 / vw, 1 / vh);
      fogCut = true;
    }
    (final.u.uPx.value as THREE.Vector2).set(1 / size.width, 1 / size.height);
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
    render(scene, camera, time, frameMs) {
      if (disposed || !main) return { sceneCalls: 0, sceneTriangles: 0 };
      const t = still ? 0 : time;
      const before = scaleState.scale;
      if (!still) scaleState = adaptiveScale(scaleState, frameMs, LEVELS[level].frameMs);
      if (scaleState.scale !== before) rebuild();
      const target = main as THREE.WebGLRenderTarget;
      const c0 = renderer.info.render.calls;
      const t0 = renderer.info.render.triangles;
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      const sceneCalls = renderer.info.render.calls - c0;
      const sceneTriangles = renderer.info.render.triangles - t0;

      ensureFogPass();
      if (fogPass && vol.length === 2 && target.depthTexture) {
        writeFog();
        writeFlash(scene);
        const now = vol[volI];
        const before = vol[1 - volI];
        vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        fogU.tDepth.value = target.depthTexture;
        fogU.tHistory.value = before.texture;
        (fogU.uInvProj.value as THREE.Matrix4).copy(camera.projectionMatrixInverse);
        (fogU.uCamWorld.value as THREE.Matrix4).copy(camera.matrixWorld);
        (fogU.uCamPos.value as THREE.Vector3).setFromMatrixPosition(camera.matrixWorld);
        fogU.uTime.value = t;
        fogU.uFrame.value = still ? 0 : frame % 64;
        fogU.uBlend.value = fogCut ? 0 : 0.86;
        draw(fogPass, now);
        (fogU.prevVP.value as THREE.Matrix4).copy(vp);
        volI = 1 - volI;
        fogCut = false;
        final.u.tVol.value = now.texture;
        final.u.uVolOn.value = 1;
      } else {
        final.u.tVol.value = black;
        final.u.uVolOn.value = 0;
      }

      if (aoA && aoB && target.depthTexture) {
        ao.u.tDepth.value = target.depthTexture;
        (ao.u.uProj.value as THREE.Matrix4).copy(camera.projectionMatrix);
        (ao.u.uProjInv.value as THREE.Matrix4).copy(camera.projectionMatrixInverse);
        (ao.u.uRes.value as THREE.Vector2).set(aoA.width, aoA.height);
        ao.u.uFrame.value = still ? 0 : frame % 64;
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
      exposure = stepExposure(exposure, exposureGoal(baseExposure, expState), Math.min(frameMs, 100) / 1000, expState.dark);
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
      if (Number.isFinite(v) && v > 0) exposure = baseExposure = v;
    },
    setExposureGoal(o) {
      if (o.focus !== undefined) expState.focus = o.focus !== null && Number.isFinite(o.focus) && o.focus > 0 ? o.focus : null;
      if (o.dark !== undefined) expState.dark = o.dark;
    },
    setFog(spec) {
      fogSpec = spec;
      fogCut = true;
    },
    setFogWeights(a, b) {
      fogWeights.A = Number.isFinite(a) ? a : 1;
      fogWeights.B = Number.isFinite(b) ? b : 1;
    },
    setStill(on) {
      still = on;
    },
    setMood(mood) {
      const g = gradeFor(mood);
      exposure = baseExposure = g.exposure;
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
