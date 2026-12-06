import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { nonUnitNormals, wrongWinding } from "../../../render/geometryCheck";
import { buildVitrine, createMaker } from "../../../render/kit";
import type { MaterialKit } from "../../../render/materials";
import type { Draw } from "../../../render/paint";
import { triangleCount } from "../../../render/slab";
import type { Own } from "../../types";
import type { Box2 } from "../../../world/collision";
import { COAT_RACK, FURNITURE_COLLIDERS, OBJECT_ANCHORS, ROOM, VITRINE, WINDOW } from "../places";
import { buildCoatRack, coatCrease, COAT_OFFSET, COAT_POCKET, COAT_RINGS, coatFold, coatFrontZ, hatGeometries, HAT, RACK } from "./coatRack";
import { CAN_AT, COAT_AT, SEEDLING_AT, SILL_X, VITRINE_AT, VITRINE_SIZE } from "./fixtures";
import { buildSeedling, buildWateringCan, plantGeometry, POT, stage } from "./seedling";
import { buildAntessalaVitrine } from "./vitrine";

/** Os `Draw` das texturas pedidas pelo kit de mentira, por chave (os testes de cor os pintam num contexto falso). */
const DRAWS = new Map<string, Draw>();

/** Kit de mentira (sem WebGL): materiais de verdade e texturas que só guardam a chave (e o `Draw`). */
function stub() {
  const textures = new Map<string, THREE.Texture>();
  const kit = {
    phong: (o: THREE.MeshPhongMaterialParameters) => new THREE.MeshPhongMaterial(o),
    basic: (o: THREE.MeshBasicMaterialParameters) => new THREE.MeshBasicMaterial(o),
    texture: (key: string, draw?: Draw) => {
      if (draw) DRAWS.set(key, draw);
      let t = textures.get(key); // como o kit de verdade: uma textura por chave
      if (!t) {
        t = new THREE.Texture();
        t.name = key;
        textures.set(key, t);
      }
      return t;
    },
  } as unknown as MaterialKit;
  return createMaker(THREE, kit, (<T>(x: T) => x) as unknown as Own, "antessala");
}

const meshes = (root: THREE.Object3D, visibleOnly = true) => {
  const out: THREE.Mesh[] = [];
  const walk = (o: THREE.Object3D) => {
    if (visibleOnly && !o.visible) return;
    if ((o as THREE.Mesh).isMesh) out.push(o as THREE.Mesh);
    o.children.forEach(walk);
  };
  walk(root);
  return out;
};
const tris = (root: THREE.Object3D) => meshes(root).reduce((s, x) => s + triangleCount(x.geometry), 0);
const calls = (root: THREE.Object3D) => meshes(root).length;
const worldBox = (root: THREE.Object3D, at: { x: number; y: number; z: number; ry: number }) => {
  root.position.set(at.x, at.y, at.z);
  root.rotation.set(0, at.ry, 0);
  root.updateMatrixWorld(true);
  return new THREE.Box3().setFromObject(root);
};

describe("muda · estágios", () => {
  it("stage(relicCount) vai de 0 a 3, sobe com as relíquias e nunca desce", () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7, 11, 99].map(stage)).toEqual([0, 1, 1, 2, 2, 2, 3, 3, 3, 3]);
    let last = 0;
    for (let n = 0; n <= 40; n++) {
      const s = stage(n);
      expect(s).toBeGreaterThanOrEqual(last);
      expect(s).toBeLessThanOrEqual(3);
      last = s;
    }
  });

  it("entradas ruins valem 0 (nunca NaN nem estágio fora de 0..3) e a fração conta como inteiro", () => {
    for (const bad of [-1, -0.5, Number.NaN, Number.NEGATIVE_INFINITY]) expect(stage(bad), String(bad)).toBe(0);
    expect(stage(Number.POSITIVE_INFINITY)).toBe(0);
    expect(stage(2.9)).toBe(1);
    expect(stage(5.99)).toBe(2);
  });

  it("as quatro plantas existem de uma vez, só uma fica visível, e trocar o estágio não refaz geometria", () => {
    const seed = buildSeedling(stub(), 1);
    expect(seed.plants).toHaveLength(4);
    expect(seed.plants.filter((p) => p.visible)).toHaveLength(1);
    expect(seed.stage).toBe(1);
    const geos = seed.plants.map((p) => p.geometry);
    seed.setStage(3);
    expect(seed.stage).toBe(3);
    expect(seed.plants.map((p) => p.visible)).toEqual([false, false, false, true]);
    expect(seed.plants.map((p) => p.geometry)).toEqual(geos);
    expect(seed.plant.userData.dynamic).toBe(true);
    expect(seed.pot.parent?.userData.dynamic).toBeUndefined();
  });

  it("a planta cresce de estágio em estágio (altura e triângulos) e cada uma sai do vaso", () => {
    const heights: number[] = [];
    const counts: number[] = [];
    for (const s of [0, 1, 2, 3] as const) {
      const g = plantGeometry(THREE, s);
      g.computeBoundingBox();
      heights.push(g.boundingBox!.max.y - POT.soilY);
      counts.push(triangleCount(g));
      expect(g.boundingBox!.min.y, `estágio ${s}`).toBeGreaterThanOrEqual(POT.soilY - 0.001);
    }
    for (let i = 1; i < 4; i++) {
      expect(heights[i], `altura ${i}`).toBeGreaterThan(heights[i - 1]);
      expect(counts[i], `triângulos ${i}`).toBeGreaterThan(counts[i - 1]);
    }
    expect(heights[0]).toBeLessThan(0.08);
    expect(heights[3]).toBeGreaterThan(0.2);
    expect(heights[3]).toBeLessThan(0.3);
  });

  it("a planta do estágio 3 cabe no peitoril: não encosta no caixilho da janela e fica abaixo da báscula de baixo", () => {
    const seed = buildSeedling(stub(), 3);
    const b = worldBox(seed.root, SEEDLING_AT);
    // o caixilho de ferro tem a face de dentro a −2,345; o vidro de baixo vai de y = peitoril + 4 cm até +34 cm
    expect(b.min.x).toBeGreaterThan(-2.345);
    expect(b.max.x).toBeLessThan(WINDOW.wallX + 0.06 + 0.12);
    expect(b.max.y).toBeLessThan(WINDOW.sill + 0.34);
    expect(b.min.z).toBeGreaterThan(WINDOW.z0);
    expect(b.max.z).toBeLessThan(WINDOW.z1);
  });
});

describe("muda e regador · parapeito", () => {
  it("o vaso e o regador ficam sobre o granito (a pegada deles cabe no peitoril), sem se tocar, a muda ao sul do regador", () => {
    const m = stub();
    const seed = buildSeedling(m, 3);
    const can = worldBox(buildWateringCan(m).root, CAN_AT);
    const pot = worldBox(seed.root, SEEDLING_AT);
    // só o vaso e o pires pousam no granito: as folhas podem passar da borda (pendem no ar)
    seed.plant.visible = false;
    seed.plants.forEach((p) => (p.visible = false));
    seed.root.remove(seed.plant);
    const base = worldBox(seed.root, SEEDLING_AT);
    for (const [name, b] of [["vaso", base], ["regador", can]] as const) {
      expect(b.min.y, name).toBeGreaterThanOrEqual(WINDOW.sill);
      expect(b.min.y, name).toBeLessThan(WINDOW.sill + 0.004);
      expect(b.min.x, name).toBeGreaterThan(-2.345);
      expect(b.max.x, name).toBeLessThan(-2.2 + 0.004);
    }
    expect(can.max.z).toBeLessThan(base.min.z - 0.02);
    expect(pot.max.y).toBeGreaterThan(base.max.y);
    expect(SILL_X).toBeGreaterThan(-2.345);
  });

  it("as âncoras muda e regador caem sobre as peças (10 cm de folga) e o regador pesa ~12 cm de altura", () => {
    const m = stub();
    const boxes: Record<string, THREE.Box3> = { muda: worldBox(buildSeedling(m, 3).root, SEEDLING_AT), regador: worldBox(buildWateringCan(m).root, CAN_AT) };
    for (const [id, b] of Object.entries(boxes)) {
      const a = OBJECT_ANCHORS.find((o) => o.id === id)!.anchor;
      expect(a.x, `${id} x`).toBeGreaterThanOrEqual(b.min.x - 0.1);
      expect(a.x, `${id} x`).toBeLessThanOrEqual(b.max.x + 0.1);
      expect(a.z, `${id} z`).toBeGreaterThanOrEqual(b.min.z - 0.1);
      expect(a.z, `${id} z`).toBeLessThanOrEqual(b.max.z + 0.1);
    }
    expect(boxes.regador.max.y - boxes.regador.min.y).toBeGreaterThan(0.12);
    expect(boxes.regador.max.y - boxes.regador.min.y).toBeLessThan(0.2);
  });
});

describe("cabideiro · casaco e chapéu", () => {
  it("o casaco não é um cilindro: a seção muda de largura e de profundidade da gola à barra, com dobras de verdade", () => {
    const widths = COAT_RINGS.map((r) => r.a);
    const depths = COAT_RINGS.map((r) => r.b);
    expect(Math.max(...widths) / Math.min(...widths)).toBeGreaterThan(3); // do pescoço à barra
    expect(widths[widths.length - 1]).toBeGreaterThan(widths[4]); // a barra abre em A
    expect(depths[depths.length - 1]).toBeGreaterThan(depths[3]);
    // as dobras variam por ângulo e derivam de anel a anel
    const f0 = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => coatFold((k / 8) * Math.PI * 2, 4));
    expect(Math.max(...f0) - Math.min(...f0)).toBeGreaterThan(0.6);
    expect(coatFold(1.1, 3)).not.toBeCloseTo(coatFold(1.1, 7), 2);
    // o vinco da frente entra
    expect(coatCrease(0)).toBeLessThan(-0.5);
    expect(Math.abs(coatCrease(0.5))).toBeLessThan(0.01);
    expect(coatCrease(0.05)).toBeCloseTo(coatCrease(-0.05), 6);
    // a frente do casaco acompanha os anéis: o bolso cai na frente, dentro da largura da barra
    expect(coatFrontZ(0, 1.26)).toBeGreaterThan(0.09);
    expect(coatFrontZ(COAT_POCKET.x, COAT_POCKET.y)).toBeGreaterThan(0.05);
    expect(Math.abs(COAT_POCKET.x) + COAT_POCKET.w / 2).toBeLessThan(0.255);
  });

  it("o conjunto cabe na pegada do cabideiro (a colisão é a caixa do modelo) e fica na altura certa", () => {
    const parts = buildCoatRack(stub());
    const b = worldBox(parts.root, COAT_AT);
    expect(b.min.y).toBeGreaterThanOrEqual(-0.001);
    expect(b.max.y).toBeGreaterThan(1.78);
    expect(b.max.y).toBeLessThan(1.9);
    // V0.2.3: a colisão acompanha o MODELO inteiro (pés, poste, casaco e chapéu), não mais só a cruz dos pés (±2 cm)
    expect(b.min.x).toBeGreaterThanOrEqual(COAT_RACK.x0 - 0.02);
    expect(b.max.x).toBeLessThanOrEqual(COAT_RACK.x1 + 0.02);
    expect(b.min.z).toBeGreaterThanOrEqual(COAT_RACK.z0 - 0.02);
    expect(b.max.z).toBeLessThanOrEqual(COAT_RACK.z1 + 0.02);
    expect(COAT_RACK.x1 - COAT_RACK.x0 - (b.max.x - b.min.x)).toBeLessThan(0.04);
    expect(COAT_RACK.z1 - COAT_RACK.z0 - (b.max.z - b.min.z)).toBeLessThan(0.04);
    // o conjunto inteiro (casaco, chapéu) fica na sala; 06/12: quase encostado na parede sul, por pedido do dono
    expect(b.max.z).toBeLessThan(ROOM.maxZ - 0.02);
    expect(b.max.x).toBeLessThan(VITRINE.x0 - 0.1);
    // o casaco pende do gancho +z do cabideiro (a 17 cm do poste); 06/12: no canto sudeste, a frente olha para o norte,
    // para dentro da sala (quem vem do balcão vê o casaco; quem nasce na entrada o vê de lado, à direita)
    expect(COAT_OFFSET.z).toBeGreaterThan(RACK.armReach);
    expect(Math.cos(COAT_AT.ry)).toBeLessThan(-0.99);
  });

  it("a âncora do cabideiro, a do casaco e a do chapéu caem sobre o conjunto (10 cm de folga)", () => {
    const b = worldBox(buildCoatRack(stub()).root, COAT_AT);
    for (const id of ["cabideiro", "casaco", "chapeu"]) {
      const a = OBJECT_ANCHORS.find((o) => o.id === id)!.anchor;
      expect(a.x, `${id} x`).toBeGreaterThanOrEqual(b.min.x - 0.1);
      expect(a.x, `${id} x`).toBeLessThanOrEqual(b.max.x + 0.1);
      expect(a.z, `${id} z`).toBeGreaterThanOrEqual(b.min.z - 0.1);
      expect(a.z, `${id} z`).toBeLessThanOrEqual(b.max.z + 0.1);
    }
  });

  it("o chapéu é um pork pie: copa de 19 × 16 cm e 9 cm, aba curta virada para cima, topo chato com o prato afundado", () => {
    const hat = hatGeometries(THREE);
    hat.crown.computeBoundingBox();
    hat.brim.computeBoundingBox();
    const c = hat.crown.boundingBox!;
    expect(c.max.x - c.min.x).toBeGreaterThan(0.17);
    expect(c.max.x - c.min.x).toBeLessThan(0.2);
    expect(c.max.y).toBeCloseTo(HAT.crownH, 3);
    const brim = hat.brim.boundingBox!;
    expect(brim.max.x - brim.min.x).toBeGreaterThan(c.max.x - c.min.x + 0.07); // a aba sai ~4,5 cm de cada lado
    expect(brim.max.y).toBeGreaterThan(0.012); // a ponta da aba sobe
    // o prato: o centro do topo fica abaixo da borda
    const pos = hat.crown.getAttribute("position");
    let center = Infinity;
    for (let i = 0; i < pos.count; i++) if (Math.hypot(pos.getX(i), pos.getZ(i)) < 0.001) center = Math.min(center, pos.getY(i));
    expect(center).toBeLessThan(HAT.crownH - 0.008);
  });

  it("não tem o cartão roxo: a B16 o mostra só ao examinar (nenhuma cor PINTADA nos atlas do cabideiro e da vitrine é roxa)", () => {
    DRAWS.clear();
    buildCoatRack(stub());
    buildAntessalaVitrine(stub());
    expect([...DRAWS.keys()].some((k) => k.includes("cabideiro-atlas"))).toBe(true);
    expect([...DRAWS.keys()].some((k) => k.includes("vitrine-conteudo"))).toBe(true);
    for (const [key, draw] of DRAWS) {
      const colors = paintedColors(draw);
      expect(colors.length, `${key}: pintou alguma cor`).toBeGreaterThan(0);
      for (const c of colors) expect(isPurple(c), `${key}: ${c.join(",")}`).toBe(false);
    }
  });
});

/** Roda um `Draw` num contexto 2D falso e devolve as cores que ele pintou (fillStyle/strokeStyle/addColorStop). */
function paintedColors(draw: Draw): [number, number, number][] {
  const out: [number, number, number][] = [];
  const take = (v: unknown) => {
    if (typeof v !== "string") return;
    const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(v.trim());
    if (hex) {
      const h = hex[1].length === 3 ? [...hex[1]].map((x) => x + x).join("") : hex[1];
      out.push([parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]);
      return;
    }
    const rgb = /^rgba?\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)/i.exec(v.trim());
    if (rgb) out.push([Number(rgb[1]), Number(rgb[2]), Number(rgb[3])]);
  };
  const gradient = { addColorStop: (_o: number, c: string) => take(c) };
  const state: Record<string, unknown> = {};
  const g = new Proxy(state, {
    get(t, k) {
      if (k in t) return t[k as string];
      if (k === "createLinearGradient" || k === "createRadialGradient" || k === "createConicGradient") return () => gradient;
      if (k === "measureText") return (s: string) => ({ width: s.length * 6 });
      if (k === "getImageData" || k === "createImageData") return (_x: number, _y: number, w = 1, h = 1) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h });
      return () => undefined;
    },
    set(t, k, v) {
      t[k as string] = v;
      if (k === "fillStyle" || k === "strokeStyle" || k === "shadowColor") take(v);
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  // `blotches`/`grain` pintam num canvas de rascunho criado com `document` (o teste roda em node): o mesmo contexto falso serve
  const prev = (globalThis as { document?: unknown }).document;
  (globalThis as { document?: unknown }).document = { createElement: () => ({ width: 0, height: 0, getContext: () => g }) };
  try {
    draw(g, 256, 256);
  } finally {
    (globalThis as { document?: unknown }).document = prev;
    if (prev === undefined) delete (globalThis as { document?: unknown }).document;
  }
  return out;
}

/** Roxo: o azul e o vermelho passam o verde com folga (o cartão roxo da B16 não pode aparecer antes de examinar). */
function isPurple([r, g, b]: [number, number, number]): boolean {
  return b > g * 1.4 && r > g * 1.2 && b > 64;
}

describe("vitrine · kit e Antessala", () => {
  it("o kit monta duas malhas (a caixa e o vidro); o vidro é transparente, sem profundidade, fora da sombra e nunca é o alvo", () => {
    const m = stub();
    const parts = buildVitrine(m, new THREE.Group(), { w: 0.84, h: 1.82, d: 0.39, shelves: 3, doors: 2 });
    expect(parts.frame.name).toBe("vitrine-caixa");
    const glass = parts.glass;
    const mat = glass.material as THREE.MeshBasicMaterial;
    expect(mat.transparent).toBe(true);
    expect(mat.depthWrite).toBe(false);
    expect(mat.isMeshBasicMaterial).toBe(true); // sem luz: fica fora do `kit.baked`
    expect(mat.envMap).toBeNull();
    expect(glass.renderOrder).toBe(3);
    expect(glass.castShadow).toBe(false);
    expect(glass.receiveShadow).toBe(false);
    expect(glass.userData.noPick).toBe(true);
    expect(tris(parts.root)).toBeLessThan(1000);
    expect(calls(parts.root)).toBeLessThanOrEqual(2);
  });

  it("a semente entra na chave da textura: sementes iguais dividem textura e material do caixilho, diferentes não", () => {
    const m = stub();
    const opts = { w: 0.84, h: 1.82, d: 0.39, shelves: 3, doors: 2 } as const;
    const a = buildVitrine(m, new THREE.Group(), { ...opts, seed: 11 });
    const b = buildVitrine(m, new THREE.Group(), { ...opts, seed: 11 });
    const c = buildVitrine(m, new THREE.Group(), { ...opts, seed: 12 });
    const mat = (p: typeof a) => p.frame.material as THREE.MeshPhongMaterial;
    expect(mat(a)).toBe(mat(b));
    expect(mat(a).map).toBe(mat(b).map);
    expect(mat(c)).not.toBe(mat(a));
    expect(mat(c).map).not.toBe(mat(a).map);
  });

  it("o vidro fica na frente de tudo o que há dentro e dentro da largura da caixa; as prateleiras sobem em ordem", () => {
    const parts = buildVitrine(stub(), new THREE.Group(), { w: 0.84, h: 1.82, d: 0.39, shelves: 3, doors: 2 });
    const { interior, panes } = parts;
    expect(panes[0].z).toBeGreaterThan(interior.z0);
    expect(panes[0].z).toBeLessThanOrEqual(0.39 / 2);
    for (const x of panes[0].xs) expect(Math.abs(x)).toBeLessThan(0.84 / 2);
    expect(interior.shelfTops).toHaveLength(4);
    for (let i = 1; i < interior.shelfTops.length; i++) expect(interior.shelfTops[i]).toBeGreaterThan(interior.shelfTops[i - 1] + 0.2);
    expect(interior.shelfTops[3]).toBeLessThan(interior.y1);
    // um vidro só, na frente: todos os vértices dele no mesmo z (o painel é plano, sem ordem a errar)
    const pos = parts.glass.geometry.getAttribute("position");
    const zs = new Set(Array.from({ length: pos.count }, (_, i) => pos.getZ(i).toFixed(5)));
    expect(zs.size).toBe(1);
  });

  it("a vitrine da Antessala tem frascos, a pedra do Limiar e o vidro, dentro do vão e dentro da pegada", () => {
    const parts = buildAntessalaVitrine(stub());
    const b = worldBox(parts.root, VITRINE_AT);
    // a cornija e o puxador saem ~3 cm da pegada para a sala (a pegada é a do colisor)
    expect(b.min.x).toBeGreaterThanOrEqual(VITRINE.x0 - 0.04);
    expect(b.max.x).toBeLessThanOrEqual(VITRINE.x1 + 0.025);
    expect(b.min.z).toBeGreaterThanOrEqual(VITRINE.z0 - 0.03);
    expect(b.max.z).toBeLessThanOrEqual(VITRINE.z1 + 0.03);
    expect(b.max.y - b.min.y).toBeCloseTo(VITRINE_SIZE.h, 1);
    // o vidro olha para a sala (oeste): a normal do painel, em mundo
    const n = new THREE.Vector3(0, 0, 1).applyQuaternion(parts.root.quaternion);
    expect(n.x).toBeLessThan(-0.99);
    const a = OBJECT_ANCHORS.find((o) => o.id === "vitrine")!.anchor;
    expect(a.x).toBeGreaterThanOrEqual(b.min.x - 0.1);
    expect(a.x).toBeLessThanOrEqual(b.max.x + 0.1);
    expect(a.z).toBeGreaterThanOrEqual(b.min.z - 0.1);
    expect(a.z).toBeLessThanOrEqual(b.max.z + 0.1);
    // o conteúdo todo está dentro do vão (x e z) e acima do piso do vão
    parts.contents.geometry.computeBoundingBox();
    const cb = parts.contents.geometry.boundingBox!;
    expect(cb.min.x).toBeGreaterThan(parts.interior.x0);
    expect(cb.max.x).toBeLessThan(parts.interior.x1);
    expect(cb.min.z).toBeGreaterThan(parts.interior.z0);
    expect(cb.max.z).toBeLessThan(parts.panes[0].z);
    expect(cb.min.y).toBeGreaterThanOrEqual(parts.interior.y0 - 0.001);
    expect(cb.max.y).toBeLessThan(parts.interior.y1);
    // a pedra fica na prateleira do olho (1,2 m), a altura de quem examina
    expect(parts.relic.y).toBeGreaterThan(1.1);
    expect(parts.relic.y).toBeLessThan(1.4);
  });

  it("nenhuma pegada de móvel entra na de outro (todos os pares de FURNITURE_COLLIDERS; encostar vale, sobrepor não)", () => {
    type Rect = { x0: number; x1: number; z0: number; z1: number };
    const gap = (a: Rect, b: Rect) => Math.hypot(Math.max(0, a.x0 - b.x1, b.x0 - a.x1), Math.max(0, a.z0 - b.z1, b.z0 - a.z1));
    // 06/12: os dois ficam no canto sudeste, lado a lado contra a parede (encostar vale, sobrepor não)
    expect(gap(COAT_RACK, VITRINE)).toBeGreaterThan(0.15);
    const overlap = (a: Box2, b: Box2) => Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX) > 1e-6 && Math.min(a.maxZ, b.maxZ) - Math.max(a.minZ, b.minZ) > 1e-6;
    for (let i = 0; i < FURNITURE_COLLIDERS.length; i++) {
      for (let j = i + 1; j < FURNITURE_COLLIDERS.length; j++) {
        expect(overlap(FURNITURE_COLLIDERS[i], FURNITURE_COLLIDERS[j]), `pegadas ${i} e ${j}`).toBe(false);
      }
    }
  });
});

describe("B13 · orçamento por modelo", () => {
  it("triângulos e chamadas dentro do brief (cabideiro ≤ 2000/3, vitrine ≤ 800/3, muda + regador ≤ 800/3)", () => {
    const rack = buildCoatRack(stub()).root;
    const vit = buildAntessalaVitrine(stub()).root;
    const report: Record<string, [number, number]> = { cabideiro: [tris(rack), calls(rack)], vitrine: [tris(vit), calls(vit)] };
    for (const s of [0, 1, 2, 3] as const) {
      const m = stub();
      const root = buildSeedling(m, s).root;
      root.add(buildWateringCan(m).root);
      report[`muda-${s}`] = [tris(root), calls(root)];
    }
    console.info("B13 orçamento", JSON.stringify(report));
    expect(report.cabideiro[0]).toBeLessThanOrEqual(2000);
    expect(report.vitrine[0]).toBeLessThanOrEqual(800);
    for (const s of [0, 1, 2, 3]) expect(report[`muda-${s}`][0], `muda ${s}`).toBeLessThanOrEqual(800);
    for (const [name, [, c]] of Object.entries(report)) expect(c, name).toBeLessThanOrEqual(3);
  });
});

describe("B13 · winding e normais da geometria feita à mão", () => {
  it("toda malha: a normal do triângulo concorda com a do vértice e as normais são unitárias", () => {
    const m = stub();
    const roots: [string, THREE.Object3D][] = [
      ["cabideiro", buildCoatRack(m).root],
      ["vitrine", buildAntessalaVitrine(m).root],
      ["muda", (() => { const s = buildSeedling(m, 3); s.plants.forEach((p) => (p.visible = true)); return s.root; })()],
      ["regador", buildWateringCan(m).root],
    ];
    for (const [name, root] of roots) {
      for (const mesh of meshes(root, false)) {
        expect(wrongWinding(THREE, mesh.geometry), `${name} · ${mesh.name}`).toEqual([]);
        expect(nonUnitNormals(mesh.geometry), `${name} · ${mesh.name}`).toEqual([]);
      }
    }
  });
});
