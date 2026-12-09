// troca: cenário do jogo
// A portaria do jogo em volta do monitor da entrada. As peças são as MESMAS do jogo (camada `hotel`): a cena sai de
// `buildHotelScene`, os materiais do kit de alta fidelidade, a luz assada de `/game/hotel/sala.light.bin` e as luzes
// reais de `buildHotelLights`. Nada do motor (engine, sessão, cadeia de quadro, jogador) entra aqui.
//
// - Montar a sala custa segundos de CPU: isso acontece num Worker (`portaria.worker.ts` → `portaria.build.ts`) e chega
//   aqui como dados; o monitor liga na hora e a sala entra por um fundido quando fica pronta.
// - A sala é desenhada num alvo próprio, com as luzes DELA, e entra no quadro do artefato por um plano de tela cheia
//   que escreve cor e profundidade: o monitor continua aceso só pelas luzes do artefato (fica idêntico) e a lente, o
//   bloom e o acabamento do `post.js` tratam a sala como tratavam o saguão antigo.
// - A cor da sala passa pela curva do JOGO (exposição, tinta e Uchimura de `render/tone.ts`) e é devolvida ao espaço
//   da ACES do artefato, para sair na tela com o tom do jogo.
// Módulo preguiçoso: não importa react-dom nem copy.ts.
import * as THREE from "three";
import { HOTEL_ENV_AT } from "../../game/layers/hotel/fog";
import { BOUNCE, buildHotelLights, type HotelLights } from "../../game/layers/hotel/lights";
import { LAMP } from "../../game/layers/antessala/places";
import { createYardMaterial } from "../../game/render/yard";
import { attachPatch, createLightUniforms } from "../../game/render/surface";
import { GRADE, TONE_GLSL } from "../../game/render/tone";
import type { MatData, Pack } from "./portaria.build";
import { fetchPack } from "./portaria.pack";

/** O plano do vidro do monitor do artefato cai sobre a frente do monitor do jogo (a frente dele está a 18,5 cm da origem do modelo; 11 cm deixa o pé redondo do artefato atrás do teclado do jogo). */
const GLASS_AHEAD = 0.11;
/**
 * Exposição por plano, como no jogo (`render/exposure.ts`): no menu a câmera expõe para o tubo (a sala fica mais
 * escura, como numa foto de tela acesa); no recuo do "jogar" a exposição abre até a de andar do jogo.
 */
const CLOSE_EXPOSURE = 0.3;
const FADE_IN = 0.9;

export type PortariaFrame = { t: number; lit: number; flash: number; reduced: boolean; /** 0 no menu, 1 no fim do recuo. */ open: number };
export type Portaria = {
  /** Plano de tela cheia que traz a sala para a cena do artefato (cor + profundidade). */
  quad: THREE.Mesh;
  /** A lâmpada âmbar do jogo sobre o monitor do artefato: só acende no recuo (no menu o monitor é o do artefato). */
  lamp: THREE.SpotLight;
  ready: Promise<boolean>;
  setSize(width: number, height: number): void;
  render(camera: THREE.Camera, f: PortariaFrame): void;
  /** Medidas da montagem (ms), para o relatório e o `__tela`. */
  stats: Record<string, number | string>;
  dispose(): void;
};

/** A direção dominante da luz assada está no mundo do jogo; a sala entra girada, então a direção passa pelo giro. */
function rotateBakedDirs(m: THREE.MeshStandardMaterial, rot: { value: THREE.Matrix3 }) {
  const before = m.onBeforeCompile.bind(m);
  const key = m.customProgramCacheKey();
  m.customProgramCacheKey = () => `${key}:girada`;
  m.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer);
    const v = shader.vertexShader;
    if (!v.includes("decodeOct(aDa)")) return;
    shader.uniforms.uRoomRot = rot;
    shader.vertexShader = `uniform mat3 uRoomRot;\n${v.replace("decodeOct(aDa)", "(uRoomRot * decodeOct(aDa))").replace("decodeOct(aDb)", "(uRoomRot * decodeOct(aDb))")}`;
  };
}

/** Pede a sala ao Worker; sem Worker com OffscreenCanvas (ou se ele falhar), monta na página. */
function requestPack(signal: AbortSignal): Promise<{ pack: Pack; where: string }> {
  // a sala pré-montada (scripts/entrada-bake.mjs) chega em segundos; sem ela, o Worker (ou a página) monta como antes.
  // `?sala=montar` força a montagem (para comparar o pacote com a sala de verdade).
  if (new URLSearchParams(location.search).get("sala") === "montar") return buildRoom(signal);
  return fetchPack(signal).then(
    (pack) => ({ pack, where: "pacote" }),
    (why) => {
      if (signal.aborted) throw why;
      console.warn("[entrada] sem a sala pré-montada; montando:", why);
      return buildRoom(signal);
    },
  );
}

function buildRoom(signal: AbortSignal): Promise<{ pack: Pack; where: string }> {
  const local = () => import("./portaria.build").then((m) => m.buildPack(signal, false)).then(({ pack }) => ({ pack, where: "pagina" }));
  if (typeof Worker === "undefined" || typeof OffscreenCanvas === "undefined" || typeof createImageBitmap === "undefined") return local();
  return new Promise<{ pack: Pack; where: string }>((resolve, reject) => {
    let worker: Worker;
    try {
      // o Worker vem pronto de public/ (scripts/build-entrada-worker.mjs): o Turbopack serviria o .ts cru
      worker = new Worker("/entrada/portaria.worker.js");
    } catch {
      return resolve(local());
    }
    const stop = () => {
      worker.postMessage("parar");
      worker.terminate();
      reject(new DOMException("abortado", "AbortError"));
    };
    signal.addEventListener("abort", stop, { once: true });
    const fail = (why: unknown) => {
      signal.removeEventListener("abort", stop);
      worker.terminate();
      if (signal.aborted) return reject(new DOMException("abortado", "AbortError"));
      console.warn("[entrada] a portaria não montou no Worker; montando na página:", why);
      resolve(local());
    };
    worker.onerror = (e) => fail(e.message);
    worker.onmessage = (e: MessageEvent<{ pack?: Pack; error?: string }>) => {
      if (!e.data.pack) return fail(e.data.error);
      signal.removeEventListener("abort", stop);
      worker.terminate();
      resolve({ pack: e.data.pack, where: "worker" });
    };
    worker.postMessage("montar");
  });
}

// o inverso da ACES do three (`tonemapping_pars_fragment`): a cor que, depois da ACES do OutputPass, dá `y` na tela
const UNACES = /* glsl */ `
vec3 unAces(vec3 y) {
  const mat3 IN = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
  const mat3 OUT = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
  vec3 v = clamp(inverse(OUT) * clamp(y, 0.0, 0.97), 0.0, 0.97);
  vec3 a = v * 0.983729 - 1.0;
  vec3 b = v * 0.4329510 - 0.0245786;
  vec3 c = v * 0.238081 + 0.000090537;
  vec3 x = (-b - sqrt(max(b * b - 4.0 * a * c, 0.0))) / (2.0 * a);
  return max(inverse(IN) * x, 0.0) * 0.6;
}`;

/**
 * @param o onde o tampo do balcão e o vidro do monitor ficam no mundo do artefato (`DESK_Y`, `GLASS_Y`)
 */
export function createPortaria(renderer: THREE.WebGLRenderer, o: { deskY: number; glassY: number; samples: number; signal: AbortSignal; /** Sem placa de vídeo (render em software): a sala não vem; o monitor fica no escuro. */ skip?: boolean }): Portaria {
  const t0 = performance.now();
  const stats: Portaria["stats"] = {};
  const light = createLightUniforms(THREE);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0, 0, 0);
  const room = new THREE.Group();
  room.name = "portaria-do-jogo";
  scene.add(room);
  const roomRot = { value: new THREE.Matrix3() };
  const owned: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(r: T): T => (owned.push(r), r);

  // a sombra da lâmpada e do luar (as luzes do artefato não fazem sombra: ligar o mapa não muda o monitor)
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const target = keep(new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: o.samples, depthTexture: new THREE.DepthTexture(1, 1) }));
  const u = {
    tColor: { value: target.texture },
    tDepth: { value: target.depthTexture },
    fade: { value: 0 },
    exposure: { value: GRADE.exposure * CLOSE_EXPOSURE },
    shadowTint: { value: new THREE.Vector3(...GRADE.shadowTint) },
    highTint: { value: new THREE.Vector3(...GRADE.highlightTint) },
  };
  const quadMat = keep(
    new THREE.ShaderMaterial({
      uniforms: u,
      toneMapped: false,
      vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }",
      fragmentShader: /* glsl */ `uniform sampler2D tColor, tDepth; uniform float fade, exposure; uniform vec3 shadowTint, highTint; varying vec2 vUv;
        ${TONE_GLSL}
        ${UNACES}
        void main(){
          // a mesma conta do quadro do jogo (look.glsl): exposição, tinta de sombra e de alta, Uchimura
          vec3 c = texture2D(tColor, vUv).rgb * exposure;
          float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
          c *= mix(shadowTint, highTint, smoothstep(0.02, 0.6, l));
          c = uchimura3(c);
          // teto antes do inverso: perto de 1 a ACES ao contrário estoura (e o bloom do artefato transborda o tampo); a escala guarda o matiz
          c *= min(1.0, 0.9 / max(max(c.r, c.g), max(c.b, 1e-4)));
          gl_FragColor = vec4(unAces(c) * fade, 1.);
          gl_FragDepth = texture2D(tDepth, vUv).x;
        }`,
    }),
  );
  const quad = new THREE.Mesh(keep(new THREE.PlaneGeometry(2, 2)), quadMat);
  quad.name = "portaria";
  quad.frustumCulled = false;
  quad.renderOrder = -1000;
  quad.visible = false;

  // a tela acende o tampo e o teclado diante dela (as mesmas duas luzes do artefato, do lado da sala)
  const glow = new THREE.SpotLight("#cdd8ff", 0, 2.6, 1.25, 1, 1.6);
  glow.position.set(0, o.glassY, 0.02);
  glow.target.position.set(0, o.glassY - 0.25, 1);
  const lip = new THREE.PointLight("#cdd8ff", 0, 0.5, 2);
  lip.position.set(0, o.glassY, 0.07);
  scene.add(glow, glow.target, lip);
  // a lâmpada do jogo sobre o monitor do artefato (mesma cor, cone e queda do `buildHotelLights`), sem sombra
  const lamp = new THREE.SpotLight(0xffc283, 0, 7, 1.2, 0.75, 2);
  lamp.name = "lampada-do-jogo";

  let lights: HotelLights | null = null;
  let mist: THREE.Texture | null = null;
  let pmrem: THREE.PMREMGenerator | null = null;
  let env: THREE.WebGLRenderTarget | null = null;
  let live = false;
  let liveAt = -1;
  let dead = false;

  function unpack(pack: Pack): THREE.Texture[] {
    const textures = pack.textures.map((d) => {
      const t = keep(new THREE.Texture(d.image as unknown as HTMLCanvasElement));
      t.flipY = d.flipY;
      t.colorSpace = d.colorSpace as THREE.ColorSpace;
      t.wrapS = d.wrapS as THREE.Wrapping;
      t.wrapT = d.wrapT as THREE.Wrapping;
      // imagem que veio de cabeça para baixo (ImageBitmap não vira na subida): o v é invertido aqui
      t.repeat.set(d.repeat[0], d.flipUv ? -d.repeat[1] : d.repeat[1]);
      t.offset.set(d.offset[0], d.flipUv ? 1 - d.offset[1] : d.offset[1]);
      t.anisotropy = d.anisotropy;
      t.minFilter = d.minFilter as THREE.MinificationTextureFilter;
      t.magFilter = d.magFilter as THREE.MagnificationTextureFilter;
      t.generateMipmaps = d.mipmaps;
      t.name = d.name;
      t.needsUpdate = true;
      const bitmap = d.image as ImageBitmap;
      if (typeof bitmap.close === "function") owned.push({ dispose: () => bitmap.close() });
      return t;
    });
    mist = textures[pack.mist] ?? null;
    const material = (d: MatData): THREE.Material => {
      if (d.kind === "yard") return keep(createYardMaterial(THREE, d.props.hora as number));
      const m = d.kind === "standard" ? new THREE.MeshStandardMaterial() : new THREE.MeshBasicMaterial();
      Object.assign(m, d.props);
      for (const [k, v] of Object.entries(d.colors)) ((m as unknown as Record<string, THREE.Color>)[k] as THREE.Color).setRGB(v[0], v[1], v[2]);
      for (const [k, id] of Object.entries(d.maps)) (m as unknown as Record<string, THREE.Texture>)[k] = textures[id];
      const std = m as THREE.MeshStandardMaterial;
      if (d.normalScale && std.isMeshStandardMaterial) std.normalScale.set(...d.normalScale);
      if (d.surface && std.isMeshStandardMaterial) {
        attachPatch(std, light, d.surface);
        if (d.surface.lit && d.surface.baked) rotateBakedDirs(std, roomRot);
      }
      return keep(m);
    };
    const materials = pack.materials.map(material);
    const caster = keep(new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
    const geometries = pack.geometries.map((d) => {
      const g = keep(new THREE.BufferGeometry());
      const buffers = d.buffers.map((b, i) => new THREE.InterleavedBuffer(b as THREE.TypedArray, d.attrs.find((a) => a.buffer === i)?.stride ?? 1));
      for (const a of d.attrs)
        g.setAttribute(a.name, a.buffer !== undefined ? new THREE.InterleavedBufferAttribute(buffers[a.buffer], a.itemSize, a.offset ?? 0, a.normalized) : new THREE.BufferAttribute(a.array as THREE.TypedArray, a.itemSize, a.normalized));
      if (d.index) g.setIndex(new THREE.BufferAttribute(d.index as THREE.TypedArray, 1));
      for (const x of d.groups) g.addGroup(x.start, x.count, x.materialIndex);
      return g;
    });
    for (const d of pack.meshes) {
      const mat = d.shadowOnly ? caster : Array.isArray(d.mat) ? d.mat.map((i) => materials[i]) : materials[d.mat];
      let mesh: THREE.Mesh;
      if (d.instances) {
        const inst = new THREE.InstancedMesh(geometries[d.geo], mat, d.instances.length / 16);
        inst.instanceMatrix.array.set(d.instances);
        owned.push(inst);
        mesh = inst;
      } else mesh = new THREE.Mesh(geometries[d.geo], mat);
      mesh.name = d.name;
      mesh.matrixAutoUpdate = false;
      mesh.matrix.fromArray(d.matrix);
      mesh.castShadow = d.cast;
      mesh.receiveShadow = d.recv;
      mesh.renderOrder = d.order;
      room.add(mesh);
    }
    return textures;
  }

  async function build(): Promise<boolean> {
    const { pack, where } = await requestPack(o.signal);
    if (dead) return false;
    const t1 = performance.now();
    const textures = unpack(pack);
    // os mesmos pesos da camada: o fogareiro apagado, a copa mais baixa
    light.uGroupS.value.z = 0;
    light.uGroupS.value.y = 0.5;
    light.uGroupA.value.setScalar(BOUNCE.A);
    light.uGroupB.value.setScalar(BOUNCE.B);

    lights = buildHotelLights(THREE);
    lights.root.traverse((l) => {
      const d = l as THREE.DirectionalLight;
      if (d.isDirectionalLight) lights?.root.add(d.target);
    });
    room.add(lights.root);

    // a sala gira e desce para o monitor do jogo cair em (0, tampo, 0) olhando para +z
    const up = new THREE.Vector3(0, 1, 0);
    const at = new THREE.Vector3(pack.crt.x, pack.crt.y, pack.crt.z);
    const front = new THREE.Vector3(0, 0, GLASS_AHEAD).applyAxisAngle(up, pack.crt.ry).add(at);
    room.rotation.y = -pack.crt.ry;
    room.position.copy(front).applyAxisAngle(up, -pack.crt.ry).multiplyScalar(-1);
    room.position.y = o.deskY - at.y;
    room.updateMatrixWorld(true);
    roomRot.value.setFromMatrix4(room.matrixWorld);
    lamp.position.set(LAMP.x, LAMP.bulbY + 0.02, LAMP.z).applyMatrix4(room.matrixWorld);
    lamp.target.position.set(LAMP.x - 0.12, 0, LAMP.z + 0.1).applyMatrix4(room.matrixWorld);
    lamp.target.updateMatrixWorld();

    // as texturas sobem à placa aos poucos (um punhado por quadro), para o tubo não engasgar
    let slice = performance.now();
    for (const t of textures) {
      renderer.initTexture(t);
      if (performance.now() - slice < 5) continue;
      await new Promise((resolve) => requestAnimationFrame(resolve));
      if (dead) return false;
      slice = performance.now();
    }
    const t15 = performance.now();
    // os programas compilam sem travar o quadro (compilação paralela onde a placa deixa)
    const probe = new THREE.PerspectiveCamera(60, 1, 0.01, 30);
    probe.position.set(0, o.glassY, 1);
    await renderer.compileAsync(scene, probe).catch(() => {});
    if (dead) return false;
    const t2 = performance.now();
    // o reflexo da sala (como o `captureEnv` do motor): do meio dela, na altura do olho
    pmrem = new THREE.PMREMGenerator(renderer);
    const saved = renderer.getRenderTarget();
    env = pmrem.fromScene(scene, 0.02, 0.05, 30, { size: 256, position: new THREE.Vector3(...HOTEL_ENV_AT).applyMatrix4(room.matrixWorld) });
    renderer.setRenderTarget(saved);
    scene.environment = env.texture;
    lights.refresh();
    Object.assign(stats, pack.stats, { onde: where, espera: Math.round(t1 - t0), texturasMs: Math.round(t15 - t1), programas: Math.round(t2 - t15), reflexo: Math.round(performance.now() - t2), total: Math.round(performance.now() - t0), malhas: pack.meshes.length, texturas: pack.textures.length });
    return true;
  }

  if (o.skip) stats.onde = "desligada (render em software)";
  const ready = (o.skip ? Promise.resolve(false) : build()).then(
    (ok) => {
      if (dead) return false;
      live = ok;
      quad.visible = ok;
      return ok;
    },
    (error) => {
      if (!dead && (error as { name?: string })?.name !== "AbortError") console.warn("[entrada] a portaria do jogo não montou:", error);
      return false;
    },
  );

  return {
    quad,
    lamp,
    ready,
    stats,
    setSize(width, height) {
      target.setSize(Math.max(1, Math.round(width)), Math.max(1, Math.round(height)));
    },
    render(camera, f) {
      if (!live || dead || !lights) return;
      if (liveAt < 0) liveAt = f.t;
      const k = f.reduced ? 1 : Math.min(1, (f.t - liveAt) / FADE_IN);
      u.fade.value = k * k * (3 - 2 * k);
      u.exposure.value = GRADE.exposure * (CLOSE_EXPOSURE + (1 - CLOSE_EXPOSURE) * f.open);
      // a lâmpada âmbar respira como no jogo (`hotel/index.ts`); o relâmpago entra pelo luar
      const dip = f.reduced ? 1 : Math.sin(f.t * 2.3) * Math.sin(f.t * 7.1) > 0.92 ? 0.84 : 1;
      const breathe = f.reduced ? 1 : dip * (1 + Math.sin(f.t * 13) * 0.012);
      light.uGroupA.value.setScalar(BOUNCE.A * breathe);
      light.uGroupB.value.setScalar(BOUNCE.B * (1 + f.flash * 6));
      lights.update(breathe, 1 + f.flash * 6, f.t, f.reduced);
      lamp.intensity = 6.2 * breathe * f.open * u.fade.value;
      // a luz do tubo na sala: compensada pela exposição do plano, para o tampo diante da tela não mudar com ela
      const screen = f.lit / (CLOSE_EXPOSURE + (1 - CLOSE_EXPOSURE) * f.open);
      glow.intensity = 0.75 * screen * CLOSE_EXPOSURE;
      lip.intensity = 0.03 * screen * CLOSE_EXPOSURE;
      if (mist) mist.offset.x = (f.t * 0.006) % 1;
      const saved = renderer.getRenderTarget();
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      renderer.setRenderTarget(saved);
    },
    dispose() {
      if (dead) return;
      dead = true;
      live = false;
      quad.removeFromParent();
      lamp.removeFromParent();
      target.depthTexture?.dispose();
      env?.dispose();
      pmrem?.dispose();
      lights?.root.traverse((l) => (l as THREE.Light).dispose?.());
      glow.dispose();
      lip.dispose();
      lamp.dispose();
      for (const r of owned.splice(0)) {
        try {
          r.dispose();
        } catch {}
      }
      scene.clear();
    },
  };
}
