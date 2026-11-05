import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { BASEMENT_DOOR, ROOM, WALL_BAND } from "../places";
import { buildBasementDoor, leafLayout, SIGIL_PANEL_ID } from "./basementDoor";
import { SIGIL_PANEL } from "./basementDoor.textures";
import { CORK_INNER, CORKBOARD, CORKBOARD_PAPERS, CORKBOARD_PINS, CORKBOARD_SLOTS, CORKBOARD_THREAD, corkboardPoint, DOOR_FRAME_X, BASEMENT_LEAF, BASEMENT_LEAF_AT, CLOCK_AT, LEAF_PLAN, READER_AT, WALL_FOOTPRINTS, type BoardRect } from "./walls";

const hits = (a: { u0: number; u1: number; y0: number; y1: number }, b: { u0: number; u1: number; y0: number; y1: number }) => a.u0 < b.u1 && b.u0 < a.u1 && a.y0 < b.y1 && b.y0 < a.y1;

describe("paredes · pegadas", () => {
  it("cada peça cabe na parede dela, abaixo do teto e acima do pé da parede", () => {
    for (const f of WALL_FOOTPRINTS) {
      expect(f.u0, f.id).toBeGreaterThanOrEqual(ROOM.minX);
      expect(f.u1, f.id).toBeLessThanOrEqual(ROOM.maxX);
      expect(f.y0, f.id).toBeGreaterThan(0.3);
      expect(f.y1, f.id).toBeLessThan(ROOM.h);
    }
  });

  it("nenhuma toca outra na mesma parede, nem o batente da porta (com a aba de 3,5 cm)", () => {
    for (let i = 0; i < WALL_FOOTPRINTS.length; i++) {
      const a = WALL_FOOTPRINTS[i];
      const frame = DOOR_FRAME_X[a.wall];
      expect(a.u1 <= frame.u0 || a.u0 >= frame.u1, `${a.id} × batente`).toBe(true);
      for (let j = i + 1; j < WALL_FOOTPRINTS.length; j++) {
        const b = WALL_FOOTPRINTS[j];
        if (a.wall === b.wall) expect(hits(a, b), `${a.id} × ${b.id}`).toBe(false);
      }
    }
  });

  it("o relógio fica acima da barra verde (y = 1,25) e o leitor encosta no batente da porta norte pelo cabo", () => {
    const clock = WALL_FOOTPRINTS.find((f) => f.id === "relogio")!;
    expect(clock.y0).toBeGreaterThanOrEqual(WALL_BAND);
    const reader = WALL_FOOTPRINTS.find((f) => f.id === "leitor")!;
    expect(reader.u0 - DOOR_FRAME_X.n.u1).toBeGreaterThan(0.05);
    expect(reader.u0 - DOOR_FRAME_X.n.u1).toBeLessThan(0.14);
  });

  it("as peças da parede norte ficam no lado da sala e viram para ela", () => {
    for (const at of [CLOCK_AT, READER_AT]) {
      expect(at.z).toBeGreaterThan(ROOM.minZ);
      expect(at.z).toBeLessThan(ROOM.minZ + 0.01);
      expect(at.ry).toBe(0);
    }
  });
});

describe("quadro de cortiça · lugares", () => {
  const inside = (r: BoardRect) => {
    const c = Math.cos((r.rot * Math.PI) / 180);
    const s = Math.sin((r.rot * Math.PI) / 180);
    const ex = (r.w * Math.abs(c) + r.h * Math.abs(s)) / 2;
    const ey = (r.w * Math.abs(s) + r.h * Math.abs(c)) / 2;
    return r.x - ex >= -CORK_INNER.w / 2 && r.x + ex <= CORK_INNER.w / 2 && r.y - ey >= -CORK_INNER.h / 2 && r.y + ey <= CORK_INNER.h / 2;
  };
  const rects = [...CORKBOARD_PAPERS, ...CORKBOARD_SLOTS];
  const box = (r: BoardRect) => ({ u0: r.x - r.w / 2, u1: r.x + r.w / 2, y0: r.y - r.h / 2, y1: r.y + r.h / 2 });

  it("recortes e lugares ficam dentro da cortiça e não se sobrepõem", () => {
    for (const r of rects) expect(inside(r), r.id).toBe(true);
    for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) expect(hits(box(rects[i]), box(rects[j])), `${rects[i].id} × ${rects[j].id}`).toBe(false);
  });

  it("são pelo menos 4 lugares para os documentos, com id único", () => {
    expect(CORKBOARD_SLOTS.length).toBeGreaterThanOrEqual(4);
    expect(new Set(rects.map((r) => r.id)).size).toBe(rects.length);
  });

  it("cada alfinete está sobre a cortiça, no topo do recorte ou do lugar dele, e o barbante passa por todos", () => {
    for (const p of CORKBOARD_PINS) {
      const r = rects.find((x) => x.id === p.id)!;
      expect(r, p.id).toBeDefined();
      expect(Math.abs(p.x - r.x), p.id).toBeLessThan(r.w / 2);
      expect(p.y, p.id).toBeGreaterThan(r.y);
      expect(p.y, p.id).toBeLessThan(r.y + r.h / 2 + 0.02);
      expect(Math.abs(p.x), p.id).toBeLessThan(CORK_INNER.w / 2);
      expect(Math.abs(p.y), p.id).toBeLessThan(CORK_INNER.h / 2);
    }
    expect([...CORKBOARD_THREAD].sort()).toEqual(CORKBOARD_PINS.map((p) => p.id).sort());
  });

  it("corkboardPoint põe o ponto sobre a face da cortiça, em mundo", () => {
    const p = corkboardPoint(0.1, -0.05);
    expect(p.x).toBeCloseTo(-1.78 + 0.1, 9);
    expect(p.y).toBeCloseTo(1.5 - 0.05, 9);
    expect(p.z).toBeCloseTo(ROOM.minZ + 0.002 + CORKBOARD.corkZ, 9);
  });
});

describe("folha do Porão · planta", () => {
  const rects = leafLayout();
  const area = (r: (typeof rects)[number]) => (r.x1 - r.x0) * (r.y1 - r.y0);

  it("montantes, travessas e almofadas ladrilham a folha inteira, sem sobrepor", () => {
    const total = rects.reduce((s, r) => s + area(r), 0);
    expect(total).toBeCloseTo(BASEMENT_LEAF.w * BASEMENT_LEAF.h, 9);
    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i];
        const b = rects[j];
        expect(hits({ u0: a.x0, u1: a.x1, y0: a.y0, y1: a.y1 }, { u0: b.x0, u1: b.x1, y0: b.y0, y1: b.y1 }), `${a.id} × ${b.id}`).toBe(false);
      }
    }
  });

  it("o painel do sigilo é a almofada de cima do lado do puxador e a textura dele tem a medida da almofada erguida", () => {
    const p = rects.find((r) => r.id === SIGIL_PANEL_ID)!;
    expect(p.kind).toBe("almofada");
    expect(p.x0).toBeGreaterThan(0);
    expect(SIGIL_PANEL.w).toBeCloseTo(p.x1 - p.x0 - 2 * LEAF_PLAN.panelMargin, 9);
    expect(SIGIL_PANEL.h).toBeCloseTo(p.y1 - p.y0 - 2 * LEAF_PLAN.panelMargin, 9);
  });

  it("cabe dentro do vão: 2 mm de folga em cada lado, 17 mm de fresta embaixo, e a frente atrás do plano da parede", () => {
    const hw = (BASEMENT_DOOR.z1 - BASEMENT_DOOR.z0) / 2;
    expect((hw - 0.04 - BASEMENT_LEAF.w / 2) * 1000).toBeCloseTo(2, 6);
    expect((BASEMENT_LEAF.gapBottom - 0.015) * 1000).toBeCloseTo(17, 6);
    expect(BASEMENT_LEAF.gapBottom + BASEMENT_LEAF.h).toBeLessThan(BASEMENT_DOOR.top - 0.04);
    // a face da frente (local +z) olha para o oeste: fica 2 cm para dentro da parede leste
    const frontX = BASEMENT_LEAF_AT.x - BASEMENT_LEAF.t / 2;
    expect(frontX - ROOM.maxX).toBeCloseTo(0.021, 6);
  });
});

describe("folha do Porão · modelo", () => {
  it("a folha é solta, três malhas e a dobradiça fica na borda norte (a folha gira em torno dela)", () => {
    const noop = <T,>(x: T) => x;
    const kit = {
      phong: () => new THREE.MeshPhongMaterial(),
      basic: () => new THREE.MeshBasicMaterial(),
      texture: () => new THREE.Texture(),
      baked: (x: THREE.Material) => x,
      dispose: () => {},
    };
    const maker = {
      T: THREE,
      kit,
      own: noop,
      tex: () => new THREE.Texture(),
      mesh: (geo: THREE.BufferGeometry, mat: THREE.Material, parent: THREE.Object3D, x: number, y: number, z: number, o: { name?: string } = {}) => {
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(x, y, z);
        if (o.name) mesh.name = o.name;
        parent.add(mesh);
        return mesh;
      },
    } as unknown as Parameters<typeof buildBasementDoor>[0];
    const mats = { darkWood: new THREE.MeshPhongMaterial(), iron: new THREE.MeshPhongMaterial() } as unknown as Parameters<typeof buildBasementDoor>[1];
    const door = buildBasementDoor(maker, mats);
    expect(door.leaf.userData.dynamic).toBe(true);
    let meshes = 0;
    door.root.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) meshes += 1;
    });
    expect(meshes).toBe(3);
    // a dobradiça fica na borda de −x local (o norte), meia folga à esquerda do centro; a folha se estende para +x
    expect(door.hinge.position.x).toBeCloseTo(-BASEMENT_LEAF.w / 2, 9);
    expect(door.leaf.position.x).toBeCloseTo(BASEMENT_LEAF.w / 2, 9);
    // +z local → oeste (a sala); +x local → sul
    door.root.updateMatrixWorld(true);
    const front = new THREE.Vector3(0, 0, 1).transformDirection(door.root.matrixWorld);
    const right = new THREE.Vector3(1, 0, 0).transformDirection(door.root.matrixWorld);
    expect(front.x).toBeCloseTo(-1, 9);
    expect(right.z).toBeCloseTo(1, 9);
  });
});
