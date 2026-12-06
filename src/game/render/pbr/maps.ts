import type * as THREE from "three";
import { normalFrom, type PbrCanvases } from "./library";

/**
 * Os três mapas da prova B (cor sRGB, normal da altura, aspereza linear), anisotropia 8, repetição opcional. Cacheado
 * por chave: a mesma parede ou o mesmo granilite servem a vários materiais (aspectos diferentes por `tint`).
 */
export type PbrMaps = { map: THREE.Texture; normalMap: THREE.Texture; roughnessMap: THREE.Texture; strength: number };

export function createPbrMaps(three: typeof THREE, own: (t: THREE.Texture) => THREE.Texture) {
  const cache = new Map<string, PbrMaps>();
  const tex = (c: HTMLCanvasElement, srgb: boolean) => {
    const t = own(new three.CanvasTexture(c));
    t.colorSpace = srgb ? three.SRGBColorSpace : three.NoColorSpace;
    t.wrapS = t.wrapT = three.RepeatWrapping;
    t.anisotropy = 8;
    return t;
  };
  return {
    get(key: string, build: () => PbrCanvases): PbrMaps {
      const hit = cache.get(key);
      if (hit) return hit;
      const c = build();
      const maps = { map: tex(c.color, true), normalMap: tex(normalFrom(c.height, c.strength), false), roughnessMap: tex(c.rough, false), strength: c.strength };
      cache.set(key, maps);
      return maps;
    },
    clear() {
      cache.clear();
    },
  };
}
