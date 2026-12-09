// troca: cenário do jogo
// Monta a portaria do jogo (camada `hotel`) com as peças do próprio jogo e a entrega como dados (malhas, materiais,
// texturas), para atravessar de um Worker para a página: montar a sala custa segundos de CPU (as texturas da prova B
// são desenhadas em canvas de 1024–2048 px) e a entrada do site não pode travar enquanto o tubo liga.
// Roda no Worker (`portaria.worker.ts`) e, onde não há Worker com OffscreenCanvas, na própria página.
import * as THREE from "three";
import { ANTESSALA_LIGHT } from "../../game/layers/antessala/hd";
import { lightUpRoom } from "../../game/layers/hdLight";
import { buildHotelScene } from "../../game/layers/hotel/scene";
import type { Own } from "../../game/layers/types";
import { createHdKit } from "../../game/render/hdKit";
import { createMaker } from "../../game/render/kit";
import { loadLight } from "../../game/render/light/load";
import { createLightUniforms } from "../../game/render/surface";

/** O mesmo arquivo que a camada `hotel` usa (`HOTEL_LIGHT_URL`; importar o `index.ts` dela traria o episódio inteiro). */
const LIGHT_URL = "/game/hotel/sala.light.bin";
/** A caixa do monitor do jogo no quadro dele (o que some para o monitor do artefato entrar no lugar). */
const GAME_CRT = { x: 0.2, y0: 0.004, y1: 0.4, z0: -0.29, z1: 0.2 } as const;

type Img = ImageBitmap | HTMLCanvasElement;
export type TexData = { image: Img; flipY: boolean; /** Imagem de cabeça para baixo: a página inverte o v pela transformação da textura. */ flipUv?: boolean; colorSpace: string; wrapS: number; wrapT: number; repeat: [number, number]; offset: [number, number]; anisotropy: number; minFilter: number; magFilter: number; mipmaps: boolean; name: string };
export type MatData = { kind: "standard" | "basic" | "yard"; surface: { lit: boolean; baked: boolean } | null; props: Record<string, unknown>; colors: Record<string, [number, number, number]>; maps: Record<string, number>; normalScale: [number, number] | null };
export type AttrData = { name: string; itemSize: number; normalized: boolean; array?: ArrayLike<number>; buffer?: number; stride?: number; offset?: number };
export type GeoData = { attrs: AttrData[]; buffers: ArrayLike<number>[]; index: ArrayLike<number> | null; groups: { start: number; count: number; materialIndex?: number }[] };
export type MeshData = { name: string; matrix: number[]; geo: number; mat: number | number[]; cast: boolean; recv: boolean; order: number; instances: ArrayLike<number> | null; shadowOnly: boolean };
export type Pack = {
  textures: TexData[];
  materials: MatData[];
  geometries: GeoData[];
  meshes: MeshData[];
  /** Onde o monitor do jogo estava (posição e giro no mundo do jogo). */
  crt: { x: number; y: number; z: number; ry: number };
  /** A textura da névoa da janela (anda devagar). */
  mist: number;
  stats: { build: number; light: number; pack: number; triangles: number; flat: number };
};

const STD_PROPS = ["emissiveIntensity", "roughness", "metalness", "opacity", "transparent", "side", "alphaTest", "depthWrite", "depthTest", "colorWrite", "polygonOffset", "polygonOffsetFactor", "polygonOffsetUnits", "vertexColors", "flatShading", "bumpScale", "aoMapIntensity", "envMapIntensity", "toneMapped", "alphaToCoverage", "blending", "name"] as const;
const BASIC_PROPS = ["opacity", "transparent", "side", "alphaTest", "depthWrite", "depthTest", "colorWrite", "blending", "toneMapped", "vertexColors", "name"] as const;
const STD_MAPS = ["map", "normalMap", "roughnessMap", "metalnessMap", "aoMap", "emissiveMap", "alphaMap", "bumpMap"] as const;

/** Tira dos lotes estáticos os triângulos do monitor do jogo; devolve-os como malhas que só fazem sombra. */
function carveMonitor(root: THREE.Object3D, at: THREE.Vector3, ry: number): THREE.Mesh[] {
  const shadows: THREE.Mesh[] = [];
  const cos = Math.cos(-ry);
  const sin = Math.sin(-ry);
  const inside = (x: number, y: number, z: number) => {
    const dx = x - at.x;
    const dz = z - at.z;
    const lx = dx * cos + dz * sin;
    const lz = -dx * sin + dz * cos;
    const ly = y - at.y;
    return Math.abs(lx) <= GAME_CRT.x && ly >= GAME_CRT.y0 && ly <= GAME_CRT.y1 && lz >= GAME_CRT.z0 && lz <= GAME_CRT.z1;
  };
  const caster = new THREE.MeshBasicMaterial();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !mesh.name.startsWith("hotel:lote:portaria:")) return;
    const geo = mesh.geometry;
    const pos = geo.getAttribute("position");
    const index = geo.getIndex();
    const n = index ? index.count : pos.count;
    const vertex = (i: number) => (index ? index.getX(i) : i);
    const keep: number[] = [];
    const gone: number[] = [];
    for (let i = 0; i < n; i += 3) {
      const a = vertex(i);
      const b = vertex(i + 1);
      const c = vertex(i + 2);
      const cx = (pos.getX(a) + pos.getX(b) + pos.getX(c)) / 3;
      const cy = (pos.getY(a) + pos.getY(b) + pos.getY(c)) / 3;
      const cz = (pos.getZ(a) + pos.getZ(b) + pos.getZ(c)) / 3;
      (inside(cx, cy, cz) ? gone : keep).push(a, b, c);
    }
    if (gone.length === 0) return;
    // o lote tem um material só: os grupos deixam de valer com o índice novo
    geo.clearGroups();
    geo.setIndex(keep);
    if (Array.isArray(mesh.material)) mesh.material = mesh.material[0];
    if (!mesh.castShadow) return;
    const sg = new THREE.BufferGeometry();
    sg.setAttribute("position", pos);
    sg.setIndex(gone);
    const s = new THREE.Mesh(sg, caster);
    s.castShadow = true;
    s.receiveShadow = false;
    s.name = "sombra-do-monitor";
    s.userData.shadowOnly = true;
    shadows.push(s);
  });
  return shadows;
}

function createOwn(): { own: Own; drain(): void } {
  const items: (() => void)[] = [];
  const own = (<T extends { dispose(): void }>(r: T): T => {
    items.push(() => r.dispose());
    return r;
  }) as Own;
  own.add = (fn) => void items.push(fn);
  return {
    own,
    drain() {
      for (const fn of items.splice(0).reverse()) {
        try {
          fn();
        } catch {}
      }
    },
  };
}

const shown = (o: THREE.Object3D | null): boolean => {
  for (; o; o = o.parent) if (!o.visible) return false;
  return true;
};

/**
 * Monta a sala e a empacota. `bitmaps`: no Worker as texturas viajam como ImageBitmap (transferidas, sem cópia); na
 * página vão os próprios canvases.
 */
export async function buildPack(signal: AbortSignal, bitmaps: boolean): Promise<{ pack: Pack; transfer: Transferable[] }> {
  const t0 = performance.now();
  const { own, drain } = createOwn();
  const light = createLightUniforms(THREE);
  const kit = createHdKit(THREE, light);
  const root = new THREE.Group();
  const step = () =>
    new Promise<void>((resolve) => setTimeout(resolve, 0)).then(() => {
      signal.throwIfAborted();
    });
  try {
    const hotel = await buildHotelScene(createMaker(THREE, kit, own, "hotel"), root, step);
    const crt = hotel.desk.root.getObjectByName("monitor");
    if (!crt) throw new Error("portaria: o balcão do jogo não tem mais o monitor");
    const at = crt.position.clone();
    const ry = crt.rotation.y;
    hotel.finish();
    const tBuild = performance.now();
    await step();
    let flat = 0;
    try {
      const lit = await lightUpRoom(THREE, { kit, light, loadLight: (url, sig) => loadLight(url, sig) }, root, own, signal, { prefix: "hotel", url: LIGHT_URL, spec: ANTESSALA_LIGHT });
      flat = lit.outcome.flat.length;
    } catch (error) {
      if ((error as { name?: string })?.name === "AbortError") throw error;
      // luz assada fora de dia com a geometria (só em desenvolvimento o jogo lança): a sala segue com a luz que tiver
      console.warn("[entrada] luz assada da portaria:", error);
      flat = -1;
    }
    signal.throwIfAborted();
    const tLight = performance.now();
    // o monitor do jogo some (o do artefato entra no lugar); a sombra dele fica
    hotel.desk.screen.visible = false;
    for (const s of carveMonitor(root, at, ry)) root.add(s);
    root.updateMatrixWorld(true);

    const textures: TexData[] = [];
    const materials: MatData[] = [];
    const geometries: GeoData[] = [];
    const meshes: MeshData[] = [];
    const transfer: Transferable[] = [];
    const texIds = new Map<THREE.Texture, number>();
    const matIds = new Map<THREE.Material, number>();
    const geoIds = new Map<THREE.BufferGeometry, number>();
    const pending: Promise<void>[] = [];

    const texture = (t: THREE.Texture, alpha: boolean): number => {
      const hit = texIds.get(t);
      if (hit !== undefined) return hit;
      const id = textures.length;
      texIds.set(t, id);
      const data: TexData = { image: t.image as Img, flipY: t.flipY, colorSpace: t.colorSpace, wrapS: t.wrapS, wrapT: t.wrapT, repeat: [t.repeat.x, t.repeat.y], offset: [t.offset.x, t.offset.y], anisotropy: t.anisotropy, minFilter: t.minFilter, magFilter: t.magFilter, mipmaps: t.generateMipmaps, name: t.name };
      textures.push(data);
      if (bitmaps) {
        const canvas = t.image as OffscreenCanvas;
        if (alpha) {
          // textura com transparência: a cópia lenta, que não pré-multiplica a cor pelo alfa
          pending.push(
            createImageBitmap(canvas, { imageOrientation: t.flipY ? "flipY" : "none", premultiplyAlpha: "none" }).then((bitmap) => {
              data.image = bitmap;
              data.flipY = false;
              transfer.push(bitmap);
            }),
          );
        } else {
          // opaca: o conteúdo do canvas sai como está (sem cópia); a página vira a imagem pela transformação do UV
          const bitmap = canvas.transferToImageBitmap();
          data.image = bitmap;
          data.flipUv = t.flipY;
          data.flipY = false;
          transfer.push(bitmap);
        }
      }
      return id;
    };
    const rgb = (c: THREE.Color): [number, number, number] => [c.r, c.g, c.b];
    const material = (m: THREE.Material): number => {
      const hit = matIds.get(m);
      if (hit !== undefined) return hit;
      const id = materials.length;
      matIds.set(m, id);
      const std = m as THREE.MeshStandardMaterial;
      const src = m as unknown as Record<string, unknown>;
      // o pátio da janela (ShaderMaterial): só a hora viaja; a página o refaz com `createYardMaterial`
      if (typeof m.userData.yard === "number") {
        materials.push({ kind: "yard", surface: null, props: { hora: m.userData.yard }, colors: {}, maps: {}, normalScale: null });
        return id;
      }
      const kind = std.isMeshStandardMaterial ? "standard" : "basic";
      const alpha = m.transparent || m.alphaTest > 0 || !!std.alphaMap;
      const data: MatData = { kind, surface: (m.userData.surface as MatData["surface"]) ?? null, props: {}, colors: {}, maps: {}, normalScale: null };
      for (const k of kind === "standard" ? STD_PROPS : BASIC_PROPS) data.props[k] = src[k];
      data.colors.color = rgb(std.color);
      if (kind === "standard") {
        data.colors.emissive = rgb(std.emissive);
        data.normalScale = [std.normalScale.x, std.normalScale.y];
        for (const k of STD_MAPS) if (std[k]) data.maps[k] = texture(std[k] as THREE.Texture, alpha);
      } else if (std.map) data.maps.map = texture(std.map, alpha);
      materials.push(data);
      return id;
    };
    const geometry = (g: THREE.BufferGeometry): number => {
      const hit = geoIds.get(g);
      if (hit !== undefined) return hit;
      const id = geometries.length;
      geoIds.set(g, id);
      const data: GeoData = { attrs: [], buffers: [], index: g.index ? g.index.array : null, groups: g.groups.map((x) => ({ ...x })) };
      const buffers = new Map<THREE.InterleavedBuffer, number>();
      for (const [name, attr] of Object.entries(g.attributes)) {
        const inter = attr as THREE.InterleavedBufferAttribute;
        if (inter.isInterleavedBufferAttribute) {
          let b = buffers.get(inter.data);
          if (b === undefined) {
            b = data.buffers.length;
            buffers.set(inter.data, b);
            data.buffers.push(inter.data.array);
          }
          data.attrs.push({ name, itemSize: inter.itemSize, normalized: inter.normalized, buffer: b, stride: inter.data.stride, offset: inter.offset });
        } else data.attrs.push({ name, itemSize: attr.itemSize, normalized: attr.normalized, array: attr.array });
      }
      geometries.push(data);
      return id;
    };
    let triangles = 0;
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || !shown(mesh)) return;
      const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const shadowOnly = mesh.userData.shadowOnly === true;
      if (!shadowOnly && list.every((m) => !m.visible)) return; // caixas de acerto do jogo
      const inst = mesh as unknown as THREE.InstancedMesh;
      const g = mesh.geometry;
      triangles += ((g.index ? g.index.count : g.getAttribute("position").count) / 3) * (inst.isInstancedMesh ? inst.count : 1);
      meshes.push({
        name: mesh.name,
        matrix: mesh.matrixWorld.toArray(),
        geo: geometry(g),
        mat: shadowOnly ? -1 : Array.isArray(mesh.material) ? list.map(material) : material(list[0]),
        cast: mesh.castShadow,
        recv: mesh.receiveShadow,
        order: mesh.renderOrder,
        instances: inst.isInstancedMesh ? inst.instanceMatrix.array.slice(0, inst.count * 16) : null,
        shadowOnly,
      });
    });
    await Promise.all(pending);
    signal.throwIfAborted();
    const pack: Pack = {
      textures,
      materials,
      geometries,
      meshes,
      crt: { x: at.x, y: at.y, z: at.z, ry },
      mist: texIds.get(hotel.mist) ?? -1,
      stats: { build: Math.round(tBuild - t0), light: Math.round(tLight - tBuild), pack: Math.round(performance.now() - tLight), triangles: Math.round(triangles), flat },
    };
    return { pack, transfer };
  } finally {
    // os dados já saíram como arrays e imagens: o que era do three (nada disto subiu à placa) pode ir embora
    drain();
    kit.dispose();
  }
}
