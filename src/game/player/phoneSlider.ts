import type * as THREE from "three";
import type { MaterialKit } from "../render/materials";
import { mergeGeometries, ringSector, roundedSlab, type SlabPart, type V3 } from "../render/slab";
import type { PhoneKey, PhoneModel } from "./phone";
import { BASE, BLADE, DPAD, LOWER_BACK, LOWER_FRONT, NUM, NUM_KEYS, SIDE_U, SLIDER, THUMB_SPOT, TOP_KEYS, UPPER_FRONT, WING } from "./phoneSlider.layout";
import { drawSliderBase, drawSliderBlade } from "./phoneSlider.textures";

/**
 * Slider do dono (B15), em código, sem asset externo: lâmina de baixo com o teclado e a tampa de trás solta, lâmina de
 * cima com a tela trincada, o D-pad redondo e as quatro teclas de função. O polegar empurra a lâmina para cima e puxa
 * para baixo, com o tranco da mola no batente (`slideCurve`). O LCD é DOM por cima, como no flip (`runtime/phone.ts`).
 *
 * Quatro malhas, quatro chamadas: lâmina de baixo (casco + tampa), lâmina de cima (casco, teclas dela e a cabeça da
 * antena), teclado numérico e a tela. As teclas ficam num buffer por lâmina, com a faixa de vértices de cada uma (apertar
 * afunda só a dela). As numéricas se escondem com a lâmina fechada: elas ficariam atravessando a lâmina de cima.
 */

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** Deslocamento da lâmina (m) para o curso 0..1. */
export const sliderOffset = (curso: number) => clamp01(curso) * SLIDER.travel;
/** O teclado numérico só existe quando a lâmina de cima já saiu de cima dele. */
export const keypadVisible = (curso: number) => curso > 0.85;
/** Tecla que o polegar aperta em cada passo do menu. */
export const NAV_KEY = { up: "up", down: "down", ok: "ok", back: "softR" } as const satisfies Record<string, PhoneKey>;

/** Tempo do gesto em que a lâmina bate no batente, e quanto ela repica depois (fração do curso). */
const STOP = 0.82;
const REBOUND = 0.045;

/**
 * Curso da lâmina no tempo do gesto (0..1): acelera até bater no batente (a mola do trilho) e repica de leve antes de
 * assentar; nunca passa do fim do curso. Fechando é o espelho. Com movimento reduzido, sem repique.
 */
export function slideCurve(t: number, closing: boolean, reduced: boolean): number {
  const c = clamp01(t);
  if (reduced) return c * c * (3 - 2 * c);
  if (closing) return 1 - slideCurve(1 - c, false, false);
  if (c < STOP) {
    const u = c / STOP;
    return u * u;
  }
  const v = (c - STOP) / (1 - STOP);
  return 1 - REBOUND * Math.sin(Math.PI * v) * (1 - v);
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Vértices que o índice usa de verdade (o `mergeGeometries` copia só esses). */
function usedVertices(geo: THREE.BufferGeometry): number {
  const index = geo.getIndex();
  return index ? new Set(index.array).size : geo.getAttribute("position").count;
}

const dark = [0.005, 0.995] as [number, number];

export function createSliderModel(T: typeof THREE, kit: MaterialKit): PhoneModel {
  const geometries: THREE.BufferGeometry[] = [];
  const own = <G extends THREE.BufferGeometry>(geo: G) => {
    geometries.push(geo);
    return geo;
  };
  const scratch: THREE.BufferGeometry[] = [];
  const temp = <G extends THREE.BufferGeometry>(geo: G) => {
    scratch.push(geo);
    return geo;
  };
  const at = (x: number, y: number, z: number) => new T.Matrix4().setPosition(x, y, z);
  const W = SLIDER.w;
  const H = SLIDER.h;
  const U = SLIDER.upper;
  const L = SLIDER.lower;

  const side = (t: number, p: V3, perimeter: number): [number, number] => [lerp(SIDE_U[0], SIDE_U[1], p[2] / t + 0.5), perimeter];

  /* lâmina de baixo: casco + tampa de trás solta */
  const lowerShell = temp(
    roundedSlab(T, W, H, L.t, {
      radius: SLIDER.radius,
      bevel: L.bevel,
      cornerSeg: 4,
      edgeSeg: [2, 5],
      rings: 3,
      uv: (p, part, perimeter) => {
        if (part === "front") return [lerp(BASE.front.u[0], BASE.front.u[1], p[0] / W + 0.5), lerp(BASE.front.v[0], BASE.front.v[1], p[1] / H + 0.5)];
        if (part === "back") return dark;
        return side(L.t, p, perimeter);
      },
    }),
  );
  const C = SLIDER.cover;
  const coverGeo = temp(
    roundedSlab(T, C.w, C.h, C.t, {
      radius: C.radius,
      bevel: 0.0006,
      cornerSeg: 3,
      edgeSeg: [1, 3],
      rings: 2,
      back: false,
      uv: (p, part, perimeter) => {
        if (part !== "front") return side(C.t, p, perimeter);
        // deitada na textura: o topo da peça vai para a direita, a direita de quem olha para baixo
        return [lerp(BASE.cover.u[0], BASE.cover.u[1], p[1] / C.h + 0.5), lerp(BASE.cover.v[1], BASE.cover.v[0], p[0] / C.w + 0.5)];
      },
    }),
  );
  // a face de fora olha para −z; o pivô é o pé da tampa: a ponta de cima descola e passa um pouco da trava
  const coverZ = LOWER_BACK - C.t / 2 + 0.0001;
  const coverAt = at(0, C.slip, coverZ)
    .multiply(at(0, -C.h / 2, 0))
    .multiply(new T.Matrix4().makeRotationX(-C.tilt))
    .multiply(at(0, C.h / 2, 0))
    .multiply(new T.Matrix4().makeRotationY(Math.PI));
  const lowerGeo = own(mergeGeometries(T, [{ geo: lowerShell, matrix: at(0, 0, L.z) }, { geo: coverGeo, matrix: coverAt }]));

  /* lâmina de cima: casco, teclas (faixas de vértices) e a cabeça da antena no verso */
  const upperShell = temp(
    roundedSlab(T, W, H, U.t, {
      radius: SLIDER.radius,
      bevel: U.bevel,
      cornerSeg: 4,
      edgeSeg: [2, 5],
      rings: 3,
      uv: (p, part: SlabPart, perimeter) => {
        const fx = p[0] / W + 0.5;
        const fy = p[1] / H + 0.5;
        if (part === "front") return [lerp(BLADE.front.u[0], BLADE.front.u[1], fx), lerp(BLADE.front.v[0], BLADE.front.v[1], fy)];
        // verso visto de trás: espelhado em x
        if (part === "back") return [lerp(BLADE.back.u[0], BLADE.back.u[1], 1 - fx), lerp(BLADE.back.v[0], BLADE.back.v[1], fy)];
        return side(U.t, p, perimeter);
      },
    }),
  );
  const upperParts: { geo: THREE.BufferGeometry; matrix: THREE.Matrix4 }[] = [{ geo: upperShell, matrix: at(0, 0, U.z) }];

  const dpadUv = (p: V3): [number, number] => [lerp(BLADE.dpad.u[0], BLADE.dpad.u[1], p[0] / (2 * BLADE.dpadR) + 0.5), lerp(BLADE.dpad.v[0], BLADE.dpad.v[1], p[1] / (2 * BLADE.dpadR) + 0.5)];
  const dpadSide: [number, number] = [BLADE.dpad.u[0] + 0.01, BLADE.dpad.v[0] + 0.01];
  const faceUv = (x: number, y: number): [number, number] => [lerp(BLADE.front.u[0], BLADE.front.u[1], x / W + 0.5), lerp(BLADE.front.v[0], BLADE.front.v[1], y / H + 0.5)];

  // anel cromado em volta do D-pad (fixo)
  const collar = temp(ringSector(T, DPAD.r1 + 0.00025, DPAD.collar, 0, Math.PI * 2, 0.001, { seg: 18, bevel: 0.0003, uv: (p, top) => (top ? dpadUv(p) : dpadSide) }));
  upperParts.push({ geo: collar, matrix: at(DPAD.x, DPAD.y, UPPER_FRONT - 0.0007) });

  const keyBase = UPPER_FRONT + SLIDER.keyTop - SLIDER.keyThick;
  const topRanges = new Map<PhoneKey, { start: number; count: number }>();
  let vertexCount = usedVertices(upperShell) + usedVertices(collar);
  for (const k of TOP_KEYS) {
    let geo: THREE.BufferGeometry;
    let matrix: THREE.Matrix4;
    if (k.shape === "arc") {
      geo = temp(ringSector(T, DPAD.r0 + 0.0002, DPAD.r1, k.a - DPAD.half, k.a + DPAD.half, SLIDER.keyThick, { seg: 5, bevel: 0.0005, uv: (p, top) => (top ? dpadUv(p) : dpadSide) }));
      matrix = at(k.x, k.y, keyBase);
    } else if (k.shape === "disc") {
      geo = temp(
        roundedSlab(T, 2 * DPAD.center, 2 * DPAD.center, SLIDER.keyThick, {
          radius: DPAD.center,
          bevel: 0.00045,
          back: false,
          cornerSeg: 3,
          edgeSeg: [0, 0],
          rings: 1,
          uv: (p, part) => (part === "front" ? dpadUv(p) : dpadSide),
        }),
      );
      matrix = at(k.x, k.y, keyBase + SLIDER.keyThick / 2);
    } else {
      geo = temp(
        roundedSlab(T, WING.w, WING.h, SLIDER.keyThick, {
          radius: WING.r,
          bevel: 0.0004,
          back: false,
          cornerSeg: 2,
          edgeSeg: [0, 0],
          rings: 1,
          uv: (p, part) => (part === "front" ? faceUv(k.x + p[0], k.y + p[1]) : dpadSide),
        }),
      );
      matrix = at(k.x, k.y, keyBase + SLIDER.keyThick / 2);
    }
    const count = usedVertices(geo);
    topRanges.set(k.key, { start: vertexCount, count });
    vertexCount += count;
    upperParts.push({ geo, matrix });
  }
  // cabeça da antena atrás da placa (só aparece com a lâmina aberta, vista de trás)
  const antenna = temp(
    roundedSlab(T, 0.0175, 0.012, 0.0022, {
      radius: 0.002,
      bevel: 0.0005,
      back: false,
      cornerSeg: 2,
      edgeSeg: [0, 0],
      rings: 1,
      uv: () => dpadSide,
    }),
  );
  upperParts.push({ geo: antenna, matrix: at(0, H / 2 - 0.0085, U.z - U.t / 2 - 0.0001).multiply(new T.Matrix4().makeRotationY(Math.PI)) });
  const upperGeo = own(mergeGeometries(T, upperParts));
  const upperPos = upperGeo.getAttribute("position") as THREE.BufferAttribute;
  upperPos.setUsage(T.DynamicDrawUsage);
  const upperRest = Float32Array.from({ length: upperPos.count }, (_, i) => upperPos.getZ(i));

  /* teclado numérico (um buffer, uma faixa por tecla) */
  const capUv = (col: number, row: number, fx: number, fy: number): [number, number] => {
    const pad = 0.03;
    const px = pad + fx * (1 - 2 * pad);
    const py = pad + fy * (1 - 2 * pad);
    return [lerp(BASE.caps.u[0], BASE.caps.u[1], (col + px) / 3), lerp(BASE.caps.v[1], BASE.caps.v[0], (row + 1 - py) / 4)];
  };
  const numParts: { geo: THREE.BufferGeometry; matrix: THREE.Matrix4 }[] = [];
  const numRanges = new Map<PhoneKey, { start: number; count: number }>();
  const numZ = LOWER_FRONT + SLIDER.keyTop - SLIDER.keyThick / 2;
  let numVerts = 0;
  NUM_KEYS.forEach((key, i) => {
    const col = i % 3;
    const row = Math.floor(i / 3);
    const geo = temp(
      roundedSlab(T, NUM.w, NUM.h, SLIDER.keyThick, {
        radius: NUM.r,
        bevel: 0.00035,
        back: false,
        cornerSeg: 1,
        edgeSeg: [0, 0],
        rings: 1,
        uv: (p, part) => (part === "front" ? capUv(col, row, p[0] / NUM.w + 0.5, p[1] / NUM.h + 0.5) : capUv(col, row, 0.02, 0.02)),
      }),
    );
    const count = usedVertices(geo);
    numRanges.set(key, { start: numVerts, count });
    numVerts += count;
    numParts.push({ geo, matrix: at(NUM.xs[col], NUM.ys[row], numZ) });
  });
  const numGeo = own(mergeGeometries(T, numParts));
  const numPos = numGeo.getAttribute("position") as THREE.BufferAttribute;
  numPos.setUsage(T.DynamicDrawUsage);
  const numRest = Float32Array.from({ length: numPos.count }, (_, i) => numPos.getZ(i));

  for (const geo of scratch) geo.dispose();
  scratch.length = 0;

  /* tela: um plano que amostra o vidro riscado da própria textura da lâmina */
  const screenGeo = own(new T.PlaneGeometry(SLIDER.screen.w, SLIDER.screen.h));
  const screenUv = screenGeo.getAttribute("uv") as THREE.BufferAttribute;
  const screenPos = screenGeo.getAttribute("position") as THREE.BufferAttribute;
  for (let i = 0; i < screenUv.count; i++) screenUv.setXY(i, ...faceUv(screenPos.getX(i), screenPos.getY(i) + SLIDER.screen.y));

  /* materiais e texturas (do kit) */
  const bladeTex = kit.texture("celular-slider:lamina", drawSliderBlade, 256);
  const baseTex = kit.texture("celular-slider:base", drawSliderBase, 256);
  // Preto brilhante. O brilho próprio passa pelo próprio desenho: o D-pad e as marcas leem no escuro (a lanterna está
  // guardada) e o plástico continua preto.
  const bladeMat = kit.phong({ map: bladeTex, emissiveMap: bladeTex, shininess: 70, specular: 0x2c2e32, emissive: 0x3a3c40 });
  const baseMat = kit.phong({ map: baseTex, emissiveMap: baseTex, shininess: 50, specular: 0x24262a, emissive: 0x3a3c40 });
  // Luz de fundo do teclado: a serigrafia acende um pouco com o aparelho aberto.
  const keyMat = kit.phong({ map: baseTex, emissiveMap: baseTex, shininess: 40, specular: 0x24262a, emissive: 0x3a3c40 });
  const keyGlowOff = keyMat.emissive.clone();
  const keyGlowOn = new T.Color().setHex(0xa0b0b4, T.LinearSRGBColorSpace);
  const screenMat = kit.phong({ map: bladeTex, emissiveMap: bladeTex, shininess: 84, specular: 0x34363a, emissive: 0x303234 });
  const backlightOff = screenMat.emissive.clone();
  const backlightOn = new T.Color().setHex(0xc0d8cc, T.LinearSRGBColorSpace);

  const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material, parent: THREE.Object3D, name: string) => {
    const m = new T.Mesh(geo, mat);
    m.name = name;
    m.castShadow = false;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  const root = new T.Group();
  root.name = "celular";
  mesh(lowerGeo, baseMat, root, "celular-base");
  const keysMesh = mesh(numGeo, keyMat, root, "celular-teclas");
  keysMesh.visible = false;
  const lid = new T.Group();
  lid.name = "celular-lamina-grupo";
  root.add(lid);
  mesh(upperGeo, bladeMat, lid, "celular-lamina");
  const screen = mesh(screenGeo, screenMat, lid, "celular-tela");
  screen.position.set(0, SLIDER.screen.y, UPPER_FRONT + 0.00025);

  const topIndex = new Map(TOP_KEYS.map((k) => [k.key, k]));
  const numIndex = new Map(NUM_KEYS.map((key, i) => [key as PhoneKey, i]));
  const depths = new Map<PhoneKey, number>();
  let lastLid = 0;
  let closing = false;

  const sink = (pos: THREE.BufferAttribute, rest: Float32Array, range: { start: number; count: number }, d: number) => {
    for (let i = range.start; i < range.start + range.count; i++) pos.setZ(i, rest[i] - d * SLIDER.keyTravel);
    pos.addUpdateRange(range.start * 3, range.count * 3);
    pos.needsUpdate = true;
  };

  return {
    kind: "slider",
    root,
    lid,
    screen,
    screenH: SLIDER.screen.h,
    travel: SLIDER.keyTravel,
    setLid(open, reduced = false) {
      const v = clamp01(open);
      if (v !== lastLid) closing = v < lastLid;
      lastLid = v;
      const curso = slideCurve(v, closing, reduced);
      lid.position.y = sliderOffset(curso);
      keysMesh.visible = keypadVisible(curso);
    },
    setKey(key, depth) {
      const d = clamp01(depth);
      if ((depths.get(key) ?? 0) === d) return;
      depths.set(key, d);
      const top = topRanges.get(key);
      if (top) return sink(upperPos, upperRest, top, d);
      const num = numRanges.get(key);
      if (num) sink(numPos, numRest, num, d);
    },
    keyTop(key, out) {
      const t = topIndex.get(key);
      if (t) {
        const y = t.y + lid.position.y;
        const z = UPPER_FRONT + SLIDER.keyTop;
        if (t.shape === "arc") {
          const rr = (DPAD.r0 + DPAD.r1) / 2;
          return out.set(t.x + Math.cos(t.a) * rr, y + Math.sin(t.a) * rr, z);
        }
        return out.set(t.x, y, z);
      }
      const i = numIndex.get(key) ?? 4;
      return out.set(NUM.xs[i % 3], NUM.ys[Math.floor(i / 3)], LOWER_FRONT + SLIDER.keyTop);
    },
    lidEdge(out) {
      return out.set(THUMB_SPOT.x, THUMB_SPOT.y + lid.position.y, UPPER_FRONT);
    },
    screenCorners(out, openAt) {
      const off = openAt === undefined ? lid.position.y : sliderOffset(openAt);
      const hw = SLIDER.screen.w / 2;
      const hh = SLIDER.screen.h / 2;
      const y = SLIDER.screen.y + off;
      const z = screen.position.z;
      (out[0] ??= new T.Vector3()).set(-hw, y + hh, z);
      (out[1] ??= new T.Vector3()).set(hw, y + hh, z);
      (out[2] ??= new T.Vector3()).set(hw, y - hh, z);
      (out[3] ??= new T.Vector3()).set(-hw, y - hh, z);
      return out;
    },
    setBacklight(on) {
      screenMat.emissive.copy(on ? backlightOn : backlightOff);
      keyMat.emissive.copy(on ? keyGlowOn : keyGlowOff);
    },
    stats: {
      triangles: [lowerGeo, upperGeo, numGeo, screenGeo].reduce((n, geo) => n + (geo.index ? geo.index.count : geo.getAttribute("position").count) / 3, 0),
      meshes: 4,
    },
    keys: [...TOP_KEYS.map((k) => k.key), ...NUM_KEYS],
    dispose() {
      root.removeFromParent();
      for (const geo of geometries) geo.dispose();
      geometries.length = 0;
    },
  };
}
