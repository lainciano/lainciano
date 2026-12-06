import type * as THREE from "three";
import { protoColor, type KitLit, type KitMaterial, type MaterialKit } from "./materials";
import type { Draw } from "./paint";
import { attachPatch, createSurface, type LightUniforms, type SurfaceParams } from "./surface";
import type { PbrCanvases } from "./pbr/library";
import { createPbrMaps } from "./pbr/maps";

/**
 * Kit de materiais da alta fidelidade (spec do transplante §4). Cumpre o contrato `MaterialKit` (o do antigo kit PSX) para que as peças
 * antigas acendam sem reescrever: `phong` vira o material físico sem luz assada (objetos soltos, mãos), `baked` dá o
 * gêmeo com luz assada (o lote estático pede), `basic` opaco vira emissivo sem luz, `texture` segue sem espaço de cor
 * (os pixels antigos são "lineares", como no protótipo). O novo: `surface` (compartilhado por chave) e `paint`
 * (cor em sRGB, dado sem espaço de cor). Tudo morre no `dispose`. Arquivo `hdKit.ts` e não `kit.ts`: um `kit.ts`
 * sombrearia o diretório `render/kit/`.
 */

export type TextureKind = "color" | "data";

export type PbrOptions = { color?: THREE.ColorRepresentation; normalScale?: number; repeat?: readonly [number, number]; roughness?: number; metalness?: number; baked?: boolean };

export type HdKit = MaterialKit & {
  surface(key: string, p: SurfaceParams): THREE.MeshStandardMaterial;
  /**
   * Material da prova B (M2): cor, normal e aspereza do mesmo desenho (`render/pbr/library.ts`), 1024–2048 px,
   * anisotropia 8. `build` só roda na primeira vez de cada chave.
   */
  pbr(key: string, build: () => PbrCanvases, o?: PbrOptions): THREE.MeshStandardMaterial;
  paint(key: string, draw: Draw, size: 256 | 512 | 1024, kind: TextureKind): THREE.CanvasTexture;
  light: LightUniforms;
};

/** Phong (brilho) para rugosidade do three, que eleva a rugosidade ao quadrado: α = sqrt(2/(n+2)), rugosidade = sqrt(α). */
export function shininessToRoughness(shininess: number): number {
  const n = Math.max(0, Number.isFinite(shininess) ? shininess : 0);
  return Math.min(1, Math.max(0.25, (2 / (n + 2)) ** 0.25));
}

/** Cor na convenção do kit antigo (hex ou CSS lidos como lineares). */
export function legacyColor(three: typeof THREE, v: number | string): THREE.Color {
  return protoColor(three, v);
}

const colorOf = (three: typeof THREE, v: unknown, fallback: number): THREE.Color =>
  v === undefined || v === null ? legacyColor(three, fallback) : typeof v === "number" || typeof v === "string" ? legacyColor(three, v) : (v as THREE.Color).clone();

/** Propriedades de `Material` que passam como estão do pedido antigo ao material novo. */
const PASS = ["side", "transparent", "opacity", "depthWrite", "depthTest", "colorWrite", "polygonOffset", "polygonOffsetFactor", "polygonOffsetUnits", "alphaTest", "vertexColors", "name", "toneMapped", "visible"] as const;
const MAPS = ["map", "normalMap", "normalScale", "bumpMap", "bumpScale", "emissiveMap", "alphaMap", "aoMap", "aoMapIntensity", "flatShading"] as const;

export function createHdKit(three: typeof THREE, light: LightUniforms): HdKit {
  const owned = new Set<THREE.Material>();
  const surfaces = new Map<string, THREE.MeshStandardMaterial>();
  const textures = new Map<string, THREE.CanvasTexture>();
  const twins = new Map<THREE.Material, THREE.Material>();
  const pbrTextures = new Set<THREE.Texture>();
  const pbrMaps = createPbrMaps(three, (t) => {
    pbrTextures.add(t);
    return t;
  });
  let disposed = false;
  const track = <T extends THREE.Material>(m: T): T => {
    if (!disposed) owned.add(m);
    return m;
  };

  const canvasTexture = (key: string, draw: Draw, size: number, space: THREE.ColorSpace, anisotropy: number) => {
    const cached = textures.get(key);
    if (cached) return cached;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const g = canvas.getContext("2d", { willReadFrequently: true });
    if (!g) throw new Error(`kit: sem contexto 2D para a textura "${key}"`);
    draw(g as CanvasRenderingContext2D, size, size);
    const t = new three.CanvasTexture(canvas);
    t.colorSpace = space;
    t.wrapS = three.RepeatWrapping;
    t.wrapT = three.RepeatWrapping;
    t.minFilter = three.LinearMipmapLinearFilter;
    t.magFilter = three.LinearFilter;
    t.anisotropy = anisotropy;
    t.name = key;
    if (!disposed) textures.set(key, t);
    return t;
  };

  const fromLegacy = (o: Record<string, unknown>, baked: boolean): THREE.MeshStandardMaterial => {
    const m = createSurface(three, { roughness: shininessToRoughness((o.shininess as number | undefined) ?? 12), metalness: 0, baked }, light);
    m.color.copy(colorOf(three, o.color, 0xffffff));
    m.emissive.copy(colorOf(three, o.emissive, 0x000000));
    if (typeof o.emissiveIntensity === "number") m.emissiveIntensity = o.emissiveIntensity;
    const target = m as unknown as Record<string, unknown>;
    for (const k of [...PASS, ...MAPS]) if (o[k] !== undefined) target[k] = o[k];
    return m;
  };

  return {
    light,
    phong(o) {
      return track(fromLegacy(o as Record<string, unknown>, false)) as KitLit;
    },
    basic(o) {
      const raw = o as Record<string, unknown>;
      if (raw.transparent || (typeof raw.opacity === "number" && raw.opacity < 1)) {
        const b = new three.MeshBasicMaterial(o);
        b.color.copy(colorOf(three, raw.color, 0xffffff));
        return track(b) as KitMaterial;
      }
      const m = createSurface(three, { color: 0x000000, lit: false }, light);
      m.emissive.copy(colorOf(three, raw.color, 0xffffff));
      if (raw.map) m.emissiveMap = raw.map as THREE.Texture;
      const target = m as unknown as Record<string, unknown>;
      for (const k of PASS) if (raw[k] !== undefined) target[k] = raw[k];
      return track(m) as KitMaterial;
    },
    baked(source) {
      const s = source as THREE.MeshStandardMaterial;
      if (!s.isMeshStandardMaterial || !s.userData.surface?.lit) return source;
      if (s.userData.surface.baked) return source;
      const cached = twins.get(source);
      if (cached) return cached;
      const twin = s.clone();
      attachPatch(twin, light, { lit: true, baked: true });
      twin.name = s.name ? `${s.name}:assado` : "assado";
      track(twin);
      if (!disposed) twins.set(source, twin);
      return twin;
    },
    texture(key, draw, size) {
      return canvasTexture(`legado:${key}`, draw, size, three.NoColorSpace, 1);
    },
    surface(key, p) {
      const cached = surfaces.get(key);
      if (cached) return cached;
      const m = track(createSurface(three, p, light));
      m.name = key;
      if (!disposed) surfaces.set(key, m);
      return m;
    },
    pbr(key, build, o = {}) {
      const rep = o.repeat ?? [1, 1];
      const mk = `pbr:${key}:${rep[0]}x${rep[1]}:${o.color ?? ""}:${o.normalScale ?? ""}:${o.roughness ?? ""}:${o.metalness ?? ""}:${o.baked ?? true}`;
      const cached = surfaces.get(mk);
      if (cached) return cached;
      const maps = pbrMaps.get(`${key}:${rep[0]}x${rep[1]}`, build);
      if (rep[0] !== 1 || rep[1] !== 1) for (const t of [maps.map, maps.normalMap, maps.roughnessMap]) t.repeat.set(rep[0], rep[1]);
      const m = track(
        createSurface(
          three,
          { color: o.color ?? 0xffffff, map: maps.map, normalMap: maps.normalMap, roughnessMap: maps.roughnessMap, normalScale: o.normalScale, roughness: o.roughness ?? 1, metalness: o.metalness ?? 0, baked: o.baked ?? true },
          light,
        ),
      );
      m.name = mk;
      if (!disposed) surfaces.set(mk, m);
      return m;
    },
    paint(key, draw, size, kind) {
      return canvasTexture(`hd:${key}`, draw, size, kind === "color" ? three.SRGBColorSpace : three.NoColorSpace, kind === "color" ? 8 : 4);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const m of owned) m.dispose();
      for (const t of textures.values()) t.dispose();
      for (const t of pbrTextures) t.dispose();
      pbrTextures.clear();
      pbrMaps.clear();
      owned.clear();
      surfaces.clear();
      textures.clear();
      twins.clear();
    },
  };
}
