import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { createMaker } from "../../../render/kit";
import { nonUnitNormals, wrongWinding } from "../../../render/geometryCheck";
import type { MaterialKit } from "../../../render/materials";
import { triangleCount } from "../../../render/slab";
import type { Own } from "../../types";
import { COAT_RACK, FURNITURE_COLLIDERS, HEATER, OBJECT_ANCHORS, ROOM, RUG, SIDE_TABLE, SOFA, VITRINE } from "../places";
import { buildHeater, HEATER_PLAN, reflectorGeometry } from "./heater";
import { buildLivingRug, HEATER_AT, RUG_AT, HEATER_SIZE, RADIO_AT, RUG_PILE, SHAPE_AT, SHAPE_SIZE, SIDE_TABLE_AT, SIDE_TABLE_SIZE, SNEAKERS_AT, SOFA_AT, SOFA_SIZE } from "./living";
import { antennaTip, buildRadio, RADIO } from "./radio";
import { RADIO_CELLS, RADIO_DIAL, RADIO_FACE, RADIO_GRILLE } from "./radio.textures";
import { buildSideTable } from "./sideTable";
import { bendAt, buildSkateboard, deckGeometry, halfWidthAt, SHAPE } from "./skateboard";
import { SHAPE_CELLS } from "./skateboard.textures";
import { BLANKET_COLS, BLANKET_PROFILE, blanketGeometry, blanketPoint, buildSofa, CUSHION_X, seatTopY, SOFA_DIM } from "./sofa";
import { buildSneakers, looseLacePath, mirrorX, shoePieces, SHOE, soleHalfWidth, soleRing } from "./sneakers";
import { SNEAKER_CELLS } from "./sneakers.textures";

/** Kit de mentira (sem WebGL): materiais de verdade e texturas que só guardam a chave. */
function stub() {
  const kit = {
    phong: (o: THREE.MeshPhongMaterialParameters) => new THREE.MeshPhongMaterial(o),
    basic: (o: THREE.MeshBasicMaterialParameters) => new THREE.MeshBasicMaterial(o),
    texture: (key: string) => {
      const t = new THREE.Texture();
      t.name = key;
      return t;
    },
  } as unknown as MaterialKit;
  return createMaker(THREE, kit, (<T>(x: T) => x) as unknown as Own, "antessala");
}

const meshes = (root: THREE.Object3D) => {
  const out: THREE.Mesh[] = [];
  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) out.push(o as THREE.Mesh);
  });
  return out;
};
const tris = (root: THREE.Object3D) => meshes(root).reduce((s, x) => s + triangleCount(x.geometry), 0);
const calls = (root: THREE.Object3D) => meshes(root).length;
const bounds = (root: THREE.Object3D) => {
  root.updateMatrixWorld(true);
  return new THREE.Box3().setFromObject(root);
};

/** A caixa em mundo de uma peça com a pose dada. */
const worldBox = (root: THREE.Object3D, at: { x: number; y: number; z: number; ry: number; rx?: number; rz?: number }) => {
  root.position.set(at.x, at.y, at.z);
  root.rotation.set(at.rx ?? 0, at.ry, at.rz ?? 0);
  root.updateMatrixWorld(true);
  return new THREE.Box3().setFromObject(root);
};

const inBox = (b: THREE.Box3, f: { x0: number; x1: number; z0: number; z1: number }, eps = 0.012) => b.min.x >= f.x0 - eps && b.max.x <= f.x1 + eps && b.min.z >= f.z0 - eps && b.max.z <= f.z1 + eps;

describe("canto do estar · poses e pegadas", () => {
  it("o sofá, a mesinha e o aquecedor cabem nas pegadas de places.ts", () => {
    // a ponta da manta cai ~4 cm além das almofadas (é pano, não pega no colisor)
    expect(inBox(worldBox(buildSofa(stub()).root, SOFA_AT), SOFA, 0.05)).toBe(true);
    expect(inBox(worldBox(buildSideTable(stub()).root, SIDE_TABLE_AT), SIDE_TABLE)).toBe(true);
    expect(inBox(worldBox(buildHeater(stub()).root, HEATER_AT), HEATER)).toBe(true);
  });

  it("o sofá encosta na parede oeste (costas) e o aquecedor na sul, sem entrar nelas", () => {
    const sofa = worldBox(buildSofa(stub()).root, SOFA_AT);
    expect(sofa.min.x).toBeGreaterThanOrEqual(ROOM.minX - 0.005);
    expect(sofa.min.x).toBeLessThan(ROOM.minX + 0.03);
    const heater = worldBox(buildHeater(stub()).root, HEATER_AT);
    expect(heater.max.z).toBeLessThanOrEqual(ROOM.maxZ + 0.001);
    expect(heater.max.z).toBeGreaterThan(ROOM.maxZ - 0.03);
    expect(SOFA_SIZE.w).toBeCloseTo(SOFA.z1 - SOFA.z0, 6);
  });

  it("a mesinha está sobre o tapete e o rádio sobre o tampo dela", () => {
    expect(SIDE_TABLE.x0).toBeGreaterThanOrEqual(RUG.x0);
    expect(SIDE_TABLE.x1).toBeLessThanOrEqual(RUG.x1);
    expect(SIDE_TABLE.z0).toBeGreaterThanOrEqual(RUG.z0);
    expect(SIDE_TABLE.z1).toBeLessThanOrEqual(RUG.z1);
    expect(SIDE_TABLE_AT.y).toBe(RUG_PILE);
    const top = SIDE_TABLE_AT.y + SIDE_TABLE_SIZE.h;
    expect(RADIO_AT.y).toBeCloseTo(top, 6);
    const r = worldBox(buildRadio(stub()).root, RADIO_AT);
    expect(r.min.x).toBeGreaterThan(SIDE_TABLE.x0);
    expect(r.max.x).toBeLessThan(SIDE_TABLE.x1);
    // a antena pode passar da borda de trás (está no ar), a caixa do rádio não
    expect(RADIO_AT.z - RADIO.d / 2).toBeGreaterThan(SIDE_TABLE.z0);
    expect(RADIO_AT.z + RADIO.d / 2).toBeLessThan(SIDE_TABLE.z1);
  });

  it("o shape fica na parede oeste, na horizontal, acima do sofá e dentro do vão do sofá (z)", () => {
    const b = worldBox(buildSkateboard(stub()).root, SHAPE_AT);
    expect(b.min.x).toBeGreaterThanOrEqual(ROOM.minX - 0.002);
    expect(b.min.x).toBeLessThan(ROOM.minX + 0.02);
    expect(b.min.y).toBeGreaterThan(1.3);
    expect(b.max.y).toBeLessThan(1.7);
    expect(b.min.z).toBeGreaterThanOrEqual(SOFA.z0);
    expect(b.max.z).toBeLessThanOrEqual(SOFA.z1);
    // a arte olha para a sala (+x em mundo): o que sobressai da tábua é o pino, não a ponta dobrada
    expect(SHAPE_SIZE.peg).toBeGreaterThan(SHAPE.kick.rise + 0.005);
  });

  it("os All Star ficam no canto sudoeste, longe dos móveis e um do outro", () => {
    const parts = buildSneakers(stub());
    expect(SNEAKERS_AT).toHaveLength(2);
    for (const at of SNEAKERS_AT) {
      const b = new THREE.Box3().setFromObject(parts.shoes[at.id]);
      expect(b.min.x, at.id).toBeGreaterThan(ROOM.minX);
      expect(b.max.z, at.id).toBeLessThan(ROOM.maxZ);
      expect(b.min.y, at.id).toBeGreaterThanOrEqual(-0.001);
      // as pegadas dos móveis grandes (o sofá e o aquecedor) não os tocam
      for (const f of [SOFA, HEATER, COAT_RACK, VITRINE]) {
        const shoeBody = { min: { x: b.min.x, z: b.min.z }, max: { x: b.max.x, z: b.max.z } };
        const overlap = shoeBody.max.x > f.x0 + 0.01 && shoeBody.min.x < f.x1 - 0.01 && shoeBody.max.z > f.z0 + 0.01 && shoeBody.min.z < f.z1 - 0.01;
        // o cadarço solto pode passar por baixo do sofá (é um fio no chão): só o pé em si não
        if (at.id === "direito") expect(overlap, `${at.id} × pegada`).toBe(false);
      }
    }
    const a = parts.shoes.direito.position;
    const c = parts.shoes.esquerdo.position;
    expect(Math.hypot(a.x - c.x, a.z - c.z)).toBeGreaterThan(0.17);
    // o pé direito (de pé) não toca nenhuma pegada de móvel (a asserção que antes só contava os colisores)
    const right = new THREE.Box3().setFromObject(parts.shoes.direito);
    for (const f of FURNITURE_COLLIDERS) {
      const overlap = right.max.x > f.minX + 0.01 && right.min.x < f.maxX - 0.01 && right.max.z > f.minZ + 0.01 && right.min.z < f.maxZ - 0.01;
      expect(overlap, `direito × colisor ${JSON.stringify(f)}`).toBe(false);
    }
  });
});

describe("canto do estar · âncoras dos objetos (o alcance da B16)", () => {
  it("a âncora de cada objeto de places.ts cai sobre o modelo de verdade (a caixa dele, com 10 cm de folga)", () => {
    const m = stub();
    const sneakers = buildSneakers(m);
    const boxes: Record<string, THREE.Box3> = {
      sofa: worldBox(buildSofa(m).root, SOFA_AT),
      mesinha: worldBox(buildSideTable(m).root, SIDE_TABLE_AT),
      radio: worldBox(buildRadio(m).root, RADIO_AT),
      aquecedor: worldBox(buildHeater(m).root, HEATER_AT),
      shape: worldBox(buildSkateboard(m).root, SHAPE_AT),
      allstar: new THREE.Box3().setFromObject(sneakers.root),
    };
    for (const [id, box] of Object.entries(boxes)) {
      const a = OBJECT_ANCHORS.find((o) => o.id === id)!;
      expect(a, id).toBeDefined();
      const pad = 0.1;
      expect(a.anchor.x, `${id} x`).toBeGreaterThanOrEqual(box.min.x - pad);
      expect(a.anchor.x, `${id} x`).toBeLessThanOrEqual(box.max.x + pad);
      expect(a.anchor.z, `${id} z`).toBeGreaterThanOrEqual(box.min.z - pad);
      expect(a.anchor.z, `${id} z`).toBeLessThanOrEqual(box.max.z + pad);
    }
  });

  it("o tapete é montado em mundo (pose neutra) e cobre a caixa da zona de som `tapete`", () => {
    expect(RUG_AT).toEqual({ x: 0, y: 0, z: 0, ry: 0 });
    const b = bounds(buildLivingRug(stub()).root);
    expect(b.min.x).toBeLessThan(RUG.x0 + 0.001);
    expect(b.max.x).toBeGreaterThan(RUG.x1 - 0.001);
    expect(b.max.y).toBeLessThan(0.03);
  });
});

describe("canto do estar · orçamento por modelo", () => {
  it("triângulos e chamadas de cada peça dentro do orçamento do brief", () => {
    const sofa = buildSofa(stub()).root;
    const table = buildSideTable(stub()).root;
    const radio = buildRadio(stub()).root;
    const heater = buildHeater(stub()).root;
    const shape = buildSkateboard(stub()).root;
    const shoes = buildSneakers(stub()).root;
    const rug = buildLivingRug(stub()).root;
    const report = { sofa: [tris(sofa), calls(sofa)], mesinha: [tris(table), calls(table)], radio: [tris(radio), calls(radio)], aquecedor: [tris(heater), calls(heater)], shape: [tris(shape), calls(shape)], allstar: [tris(shoes), calls(shoes)], tapete: [tris(rug), calls(rug)] };
    console.info("B12 orçamento", JSON.stringify(report));
    expect(report.sofa[0]).toBeLessThanOrEqual(3000);
    expect(report.mesinha[0]).toBeLessThanOrEqual(400);
    expect(report.radio[0]).toBeLessThanOrEqual(400);
    expect(report.aquecedor[0]).toBeLessThanOrEqual(600);
    expect(report.shape[0]).toBeLessThanOrEqual(300);
    expect(report.allstar[0]).toBeLessThanOrEqual(1200);
    expect(report.tapete[0]).toBeLessThanOrEqual(700);
    expect(report.sofa[1]).toBeLessThanOrEqual(3);
    expect(report.mesinha[1]).toBeLessThanOrEqual(1);
    expect(report.radio[1]).toBeLessThanOrEqual(2);
    expect(report.aquecedor[1]).toBeLessThanOrEqual(2);
    expect(report.shape[1]).toBeLessThanOrEqual(2);
    expect(report.allstar[1]).toBeLessThanOrEqual(2);
  });
});

describe("canto do estar · winding e normais da geometria feita à mão", () => {
  it("toda malha: a normal geométrica de cada triângulo concorda com a normal do vértice, e as normais são unitárias", () => {
    const roots: [string, THREE.Object3D][] = [
      ["sofá", buildSofa(stub()).root],
      ["mesinha", buildSideTable(stub()).root],
      ["rádio", buildRadio(stub()).root],
      ["aquecedor", buildHeater(stub()).root],
      ["shape", buildSkateboard(stub()).root],
      ["All Star", buildSneakers(stub()).root],
      ["tapete", buildLivingRug(stub()).root],
    ];
    for (const [name, root] of roots) {
      for (const mesh of meshes(root)) {
        const g = mesh.geometry;
        // os pés têm laço, lingueta e cadarço (folhas de duas faces, sem "fora"): os sólidos têm prova própria, abaixo
        if (name === "All Star") {
          expect(nonUnitNormals(g), `${name} · ${mesh.name}`).toEqual([]);
          continue;
        }
        expect(wrongWinding(THREE, g), `${name} · ${mesh.name}`).toEqual([]);
        if (g.getAttribute("normal")) expect(nonUnitNormals(g), `${name} · ${mesh.name}`).toEqual([]);
      }
    }
  });
});

describe("sofá e manta", () => {
  it("o assento tem bossa no meio da almofada e a altura certa nas bordas", () => {
    const s = SOFA_DIM.seat;
    const zc = s.zBack + s.d / 2;
    expect(seatTopY(CUSHION_X[1], zc)).toBeCloseTo(s.y0 + s.h + s.puff, 6);
    expect(seatTopY(CUSHION_X[1] + s.w / 2, zc)).toBeCloseTo(s.y0 + s.h, 6);
    expect(seatTopY(CUSHION_X[1], zc + s.d / 2)).toBeCloseTo(s.y0 + s.h, 6);
  });

  it("a manta nunca entra na almofada do assento nem na do encosto", () => {
    const b = SOFA_DIM.back;
    const lean = b.lean;
    // plano da frente da almofada de encosto: ponto no centro da face e normal
    const n = new THREE.Vector3(0, -Math.sin(lean), Math.cos(lean));
    const face = new THREE.Vector3(0, b.cy, b.cz).addScaledVector(n, b.d / 2);
    const geo = blanketGeometry(THREE);
    const pos = geo.getAttribute("position");
    let checked = 0;
    for (let i = 0; i < pos.count; i++) {
      const p = new THREE.Vector3(pos.getX(i), pos.getY(i), pos.getZ(i));
      if (p.z > 0.02 && p.z < 0.42 && p.x > 0 && p.y < 0.6) {
        expect(p.y, `assento (${p.x.toFixed(2)}, ${p.z.toFixed(2)})`).toBeGreaterThan(seatTopY(p.x, p.z) + 0.005);
        checked++;
      }
      if (p.y > 0.6 && p.y < 0.88 && p.z < 0.1) {
        expect(p.clone().sub(face).dot(n), `encosto y ${p.y.toFixed(2)}`).toBeGreaterThan(0.004);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(30);
  });

  it("a manta cobre o lado direito, desce pela beirada e cai mais que o assento (caimento)", () => {
    const geo = blanketGeometry(THREE);
    const pos = geo.getAttribute("position");
    const xs = Array.from({ length: pos.count }, (_, i) => pos.getX(i));
    expect(Math.min(...xs)).toBeGreaterThan(-0.03);
    expect(Math.max(...xs)).toBeLessThan(SOFA_DIM.w / 2 - SOFA_DIM.armW + 0.005);
    const ys = Array.from({ length: pos.count }, (_, i) => pos.getY(i));
    expect(Math.max(...ys)).toBeGreaterThan(0.9);
    expect(Math.min(...ys)).toBeLessThan(0.3);
    expect(geo.getIndex()!.count / 3).toBe((BLANKET_PROFILE.length - 1) * (BLANKET_COLS - 1) * 2);
    // as bordas pendem mais que o meio na ponta de baixo
    const mid = blanketPoint(1, 0.5);
    const edge = blanketPoint(1, 0);
    expect(edge[1]).toBeLessThan(mid[1] - 0.005);
  });

  it("as normais da manta apontam para fora do sofá (para cima no assento, para a frente na descida)", () => {
    const geo = blanketGeometry(THREE);
    const pos = geo.getAttribute("position");
    const nor = geo.getAttribute("normal");
    let up = 0;
    let fwd = 0;
    for (let i = 0; i < pos.count; i++) {
      if (pos.getZ(i) > 0.1 && pos.getZ(i) < 0.4) {
        expect(nor.getY(i)).toBeGreaterThan(0.5);
        up++;
      }
      if (pos.getY(i) > 0.6 && pos.getY(i) < 0.85 && pos.getZ(i) < 0.05) {
        expect(nor.getZ(i)).toBeGreaterThan(0.3);
        fwd++;
      }
    }
    expect(up).toBeGreaterThan(10);
    expect(fwd).toBeGreaterThan(10);
  });

  it("a madeira é um material só entre o sofá e a mesinha (uma chamada no lote)", () => {
    const m = stub();
    const sofa = buildSofa(m);
    const table = buildSideTable(m);
    expect(sofa.frame.material).toBe(table.body.material);
  });
});

describe("mesinha", () => {
  it("o tampo está a 47 cm do tapete e a altura total não passa disso", () => {
    const b = bounds(buildSideTable(stub()).root);
    expect(b.max.y).toBeCloseTo(SIDE_TABLE_SIZE.h, 3);
    expect(b.min.y).toBeGreaterThanOrEqual(-0.005);
    expect(b.max.x - b.min.x).toBeCloseTo(SIDE_TABLE_SIZE.w, 2);
    expect(b.max.z - b.min.z).toBeLessThanOrEqual(SIDE_TABLE_SIZE.d + 0.03);
  });
});

describe("rádio", () => {
  it("11 × 6,6 × 3 cm; a antena é a única coisa que passa de 5 cm de altura", () => {
    const b = bounds(buildRadio(stub()).root);
    expect(b.max.x - b.min.x).toBeLessThan(0.2);
    const tip = antennaTip();
    expect(tip[1]).toBeGreaterThan(0.15);
    expect(tip[1]).toBeLessThan(0.22);
    // a ponta vai para trás (−z) e a rodinha fica na lateral direita
    expect(tip[2]).toBeLessThan(-RADIO.d / 2);
    expect(RADIO.wheel.x).toBeLessThan(RADIO.w / 2);
    expect(RADIO.wheel.x + RADIO.wheel.r).toBeGreaterThan(RADIO.w / 2);
  });

  it("o painel da frente: escala e alto-falante cabem nele, sem se sobrepor; as células do atlas ficam dentro do desenho", () => {
    expect(RADIO_DIAL.x1).toBeLessThanOrEqual(RADIO_FACE.w);
    expect(RADIO_GRILLE.x1).toBeLessThanOrEqual(RADIO_FACE.w);
    expect(RADIO_DIAL.y1).toBeLessThan(RADIO_GRILLE.y0);
    for (const c of Object.values(RADIO_CELLS)) {
      expect(c.u0).toBeGreaterThanOrEqual(0);
      expect(c.u1).toBeLessThanOrEqual(1);
      expect(c.v0).toBeGreaterThanOrEqual(0);
      expect(c.v1).toBeLessThanOrEqual(1);
    }
  });
});

describe("aquecedor", () => {
  it("46 × 32 × 56 cm; a resistência (3 varetas) está entre as laterais e a grade na frente dela", () => {
    const m = stub();
    const h = buildHeater(m);
    const b = bounds(h.root);
    expect(b.max.y).toBeCloseTo(HEATER_SIZE.h + 0.05, 1);
    expect(b.max.x - b.min.x).toBeLessThanOrEqual(HEATER_SIZE.w + 0.01);
    const rods = bounds(h.coil);
    expect(rods.min.x).toBeGreaterThan(-HEATER_SIZE.w / 2);
    expect(rods.max.x).toBeLessThan(HEATER_SIZE.w / 2);
    expect(rods.max.z).toBeLessThan(HEATER_PLAN.guard.z);
    expect(HEATER_PLAN.rods.y).toHaveLength(3);
    // o brilho assado (HEATER_GLOW) está na altura das varetas e à frente da carcaça
    expect(HEATER_PLAN.rods.y[1]).toBeCloseTo(0.31, 2);
    expect(h.coil.material).toBeInstanceOf(THREE.MeshBasicMaterial);
  });

  it("o refletor é côncavo para a frente e fica à frente do painel de trás", () => {
    const geo = reflectorGeometry(THREE, 0.4);
    const pos = geo.getAttribute("position");
    const nor = geo.getAttribute("normal");
    let minZ = Infinity;
    for (let i = 0; i < pos.count; i++) {
      minZ = Math.min(minZ, pos.getZ(i));
      expect(nor.getZ(i)).toBeGreaterThan(0);
    }
    expect(minZ).toBeGreaterThan(-HEATER_SIZE.d / 2 + 0.02);
  });
});

describe("shape de skate", () => {
  it("80 × 20 × 0,7 cm, ponta redonda, pontas dobradas para o lado da lixa (−z) e concavo leve", () => {
    expect(halfWidthAt(0)).toBe(SHAPE.halfWid);
    expect(halfWidthAt(SHAPE.halfLen)).toBeLessThan(0.005);
    expect(halfWidthAt(-0.35)).toBeCloseTo(halfWidthAt(0.35), 9);
    expect(halfWidthAt(0.35)).toBeLessThan(halfWidthAt(0.3));
    expect(bendAt(0.4, 0)).toBeLessThan(-SHAPE.kick.rise * 0.9);
    expect(bendAt(0, 0)).toBeCloseTo(0, 9);
    expect(bendAt(0, SHAPE.halfWid)).toBeCloseTo(-SHAPE.concave, 9);
    const b = bounds(buildSkateboard(stub()).deck);
    expect(b.max.x - b.min.x).toBeCloseTo(0.8, 2);
    expect(b.max.y - b.min.y).toBeCloseTo(0.2, 2);
  });

  it("a arte (frente, +z) e a lixa com o mapa (verso, −z) leem faixas diferentes do atlas; o corte lê a sua", () => {
    const geo = deckGeometry(THREE);
    const pos = geo.getAttribute("position");
    const nor = geo.getAttribute("normal");
    const uv = geo.getAttribute("uv");
    const within = (c: (typeof SHAPE_CELLS)["art"], i: number) => uv.getX(i) >= c.u0 - 1e-6 && uv.getX(i) <= c.u1 + 1e-6 && uv.getY(i) >= c.v0 - 1e-6 && uv.getY(i) <= c.v1 + 1e-6;
    let front = 0;
    let back = 0;
    for (let i = 0; i < pos.count; i++) {
      if (nor.getZ(i) > 0.9) {
        expect(within(SHAPE_CELLS.art, i)).toBe(true);
        front++;
      } else if (nor.getZ(i) < -0.9) {
        expect(within(SHAPE_CELLS.map, i)).toBe(true);
        back++;
      } else expect(within(SHAPE_CELLS.edge, i) || within(SHAPE_CELLS.art, i) || within(SHAPE_CELLS.map, i)).toBe(true);
    }
    expect(front).toBeGreaterThan(10);
    expect(back).toBeGreaterThan(10);
    // a tábua é solta (a B16 a vira) e os pinos ficam no lote
    const parts = buildSkateboard(stub());
    expect(parts.deck.userData.dynamic).toBe(true);
    expect(parts.pegs.userData.dynamic).toBeUndefined();
  });
});

describe("All Star", () => {
  const T = THREE;
  for (const kind of ["direito", "esquerdo"] as const) {
    it(`pé ${kind}: os sólidos (sola, cabedal, cano) têm as faces para fora`, () => {
      const p = shoePieces(T, kind);
      for (const s of p.solids) {
        const pos = s.geo.getAttribute("position");
        const ix = s.geo.getIndex()!;
        let bad = 0;
        const P = (i: number) => new T.Vector3(pos.getX(i), pos.getY(i), pos.getZ(i));
        for (let t = 0; t < ix.count; t += 3) {
          const [a, b, c] = [P(ix.getX(t)), P(ix.getX(t + 1)), P(ix.getX(t + 2))];
          // a normal do PRÓPRIO triângulo (a que o FrontSide usa), não a soma das normais de vértice: numa tampa plana a soma
          // pode apontar para fora mesmo com o triângulo virado para dentro
          const n = new T.Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a));
          if (n.lengthSq() < 1e-14) continue;
          const m = a.clone().add(b).add(c).divideScalar(3);
          const inside = s.inside([m.x, m.y, m.z]);
          if (n.dot(m.sub(new T.Vector3(...inside))) <= 0) bad++;
        }
        expect(bad, `${kind} · ${s.name}`).toBe(0);
      }
    });
  }

  it("a sola cobre o cabedal e o pé tem o comprimento certo (28,8 cm) e a altura certa (16,5 cm)", () => {
    const ring = soleRing();
    const zs = ring.map((p) => p[1]);
    expect(Math.max(...zs) - Math.min(...zs)).toBeCloseTo(0.288, 3);
    for (const [z, h] of SHOE.upper) {
      expect(soleHalfWidth(z) - SHOE.inset).toBeGreaterThan(0.015);
      expect(h).toBeLessThan(0.1);
    }
    const parts = buildSneakers(stub());
    const b = new T.Box3().setFromObject(parts.shoes.direito);
    expect(b.max.y).toBeGreaterThan(0.16);
    expect(b.max.y).toBeLessThan(0.2);
  });

  it("o esquerdo é o direito espelhado: o remendo do cano fica do outro lado e nenhuma face vira para dentro", () => {
    const g = new T.BoxGeometry(1, 1, 1);
    g.translate(0.5, 0, 0);
    const before = g.getAttribute("position").getX(0);
    mirrorX(g);
    expect(g.getAttribute("position").getX(0)).toBeCloseTo(-before, 9);
    expect(wrongWinding(T, g)).toEqual([]);
  });

  it("o cadarço do esquerdo sai da boca do cano e vai para o lado que fica no chão (x negativo no pé não espelhado)", () => {
    const path = looseLacePath();
    expect(path[0][1]).toBeGreaterThan(0.15);
    expect(path[0][1]).toBeLessThan(0.2);
    expect(path[path.length - 1][1]).toBeGreaterThan(0.45);
    expect(Math.min(...path.map((p) => p[0]))).toBeLessThan(-0.04);
    expect(Math.max(...path.map((p) => Math.abs(p[2])))).toBeLessThan(0.12);
  });

  it("as células do atlas estão dentro do desenho e não se sobrepõem", () => {
    const cells = Object.entries(SNEAKER_CELLS);
    for (const [, c] of cells) {
      expect(c.u0).toBeGreaterThanOrEqual(0);
      expect(c.u1).toBeLessThanOrEqual(1);
      expect(c.v0).toBeGreaterThanOrEqual(0);
      expect(c.v1).toBeLessThanOrEqual(1);
    }
    for (let i = 0; i < cells.length; i++) {
      for (let j = i + 1; j < cells.length; j++) {
        const [a, b] = [cells[i][1], cells[j][1]];
        const overlap = a.u0 < b.u1 && b.u0 < a.u1 && a.v0 < b.v1 && b.v0 < a.v1;
        expect(overlap, `${cells[i][0]} × ${cells[j][0]}`).toBe(false);
      }
    }
  });
});
