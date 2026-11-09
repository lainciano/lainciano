import * as THREE from "three";
import { describe, expect, it } from "vitest";
import type { MaterialKit } from "../render/materials";
import { PHONE_SEAT } from "../layers/antessala/models/onCounter";
import { phoneKindFrom } from "../runtime/debug";
import type { HandsPose } from "./handsAnim";
import { createPhoneModel } from "./phone";
import { createThumbSolver, LTHUMB } from "./phoneHold";
import { createSliderModel, keypadVisible, NAV_KEY, slideCurve, sliderOffset } from "./phoneSlider";
import { LOWER_BACK, LOWER_FRONT, NUM, SLIDER, UPPER_FRONT } from "./phoneSlider.layout";

function fakeKit(): MaterialKit {
  return {
    phong: (o) => new THREE.MeshPhongMaterial(o),
    basic: (o) => new THREE.MeshBasicMaterial(o),
    baked: (m: THREE.Material) => m,
    texture: () => new THREE.CanvasTexture(undefined as unknown as HTMLCanvasElement),
    dispose: () => {},
  };
}
const model = () => createSliderModel(THREE, fakeKit());

describe("slider · curso da lâmina", () => {
  it("curso 0..1 vira deslocamento de 0 a 32 mm, limitado nas pontas", () => {
    expect(sliderOffset(0)).toBe(0);
    expect(sliderOffset(1)).toBeCloseTo(SLIDER.travel, 9);
    expect(sliderOffset(0.5)).toBeCloseTo(SLIDER.travel / 2, 9);
    expect(sliderOffset(-1)).toBe(0);
    expect(sliderOffset(2)).toBeCloseTo(SLIDER.travel, 9);
  });

  it("as teclas numéricas só aparecem com curso acima de 0,85", () => {
    expect(keypadVisible(0)).toBe(false);
    expect(keypadVisible(0.85)).toBe(false);
    expect(keypadVisible(0.8501)).toBe(true);
    expect(keypadVisible(1)).toBe(true);
  });

  it("com curso 0,85 a lâmina de cima já passou da 1ª fileira: as teclas não atravessam a lâmina", () => {
    const blade = -SLIDER.h / 2 + sliderOffset(0.85);
    expect(blade).toBeGreaterThan(NUM.ys[0] + NUM.h / 2);
  });

  it("mola: abrindo, bate no fim antes do tempo acabar, volta um pouco e assenta; nunca passa do batente", () => {
    expect(slideCurve(0, false, false)).toBe(0);
    expect(slideCurve(1, false, false)).toBeCloseTo(1, 9);
    let hit = -1;
    let dip = 1;
    for (let i = 0; i <= 200; i++) {
      const t = i / 200;
      const v = slideCurve(t, false, false);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
      if (hit < 0 && v >= 1 - 1e-6) hit = t;
      if (hit >= 0) dip = Math.min(dip, v);
    }
    expect(hit).toBeGreaterThan(0.6);
    expect(hit).toBeLessThan(0.95);
    expect(dip).toBeLessThan(0.99);
    expect(dip).toBeGreaterThan(0.93);
  });

  it("mola: fechando é o espelho (o tranco é no fim do curso de fechar, perto de 0)", () => {
    expect(slideCurve(1, true, false)).toBeCloseTo(1, 9);
    expect(slideCurve(0, true, false)).toBeCloseTo(0, 9);
    for (const t of [0.05, 0.1, 0.15]) expect(slideCurve(t, true, false)).toBeCloseTo(1 - slideCurve(1 - t, false, false), 9);
    // perto do fim de fechar a lâmina repica para fora do batente
    expect(Math.max(...[0.04, 0.08, 0.12].map((t) => slideCurve(t, true, false)))).toBeGreaterThan(0.01);
  });

  it("movimento reduzido: sem repique (monótona, nas duas direções)", () => {
    for (const closing of [false, true]) {
      let last = -1;
      for (let i = 0; i <= 100; i++) {
        const v = slideCurve(i / 100, closing, true);
        expect(v).toBeGreaterThanOrEqual(last);
        last = v;
      }
    }
  });
});

describe("slider · D-pad", () => {
  it("cada passo do menu tem a sua tecla", () => {
    expect(NAV_KEY).toEqual({ up: "up", down: "down", ok: "ok", back: "softR" });
  });
});

describe("slider · modelo", () => {
  it("quatro malhas, dentro do orçamento (≤ 3 500 triângulos)", () => {
    const m = model();
    let meshes = 0;
    m.root.traverse((o) => o instanceof THREE.Mesh && (meshes += 1));
    expect(meshes).toBe(4);
    expect(m.stats.meshes).toBe(4);
    expect(m.stats.triangles).toBeLessThanOrEqual(3500);
    expect(m.kind).toBe("slider");
  });

  it("a fábrica escolhe: slider por padrão, flip só quando pedido", () => {
    expect(createPhoneModel(THREE, fakeKit()).kind).toBe("slider");
    expect(createPhoneModel(THREE, fakeKit(), "flip").kind).toBe("flip");
  });

  it("winding: em todo triângulo das malhas a face aponta para o mesmo lado da normal do vértice", () => {
    const m = model();
    const [a, b, c, ab, ac, n] = [0, 1, 2, 3, 4, 5].map(() => new THREE.Vector3());
    m.root.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const geo = o.geometry as THREE.BufferGeometry;
      const pos = geo.getAttribute("position");
      const nor = geo.getAttribute("normal");
      const idx = geo.getIndex();
      const count = idx ? idx.count : pos.count;
      const at = (i: number) => (idx ? idx.getX(i) : i);
      for (let t = 0; t < count; t += 3) {
        a.fromBufferAttribute(pos, at(t));
        b.fromBufferAttribute(pos, at(t + 1));
        c.fromBufferAttribute(pos, at(t + 2));
        const face = ab.subVectors(b, a).cross(ac.subVectors(c, a));
        if (face.lengthSq() < 1e-16) continue;
        n.fromBufferAttribute(nor, at(t)).add(ac.fromBufferAttribute(nor, at(t + 1))).add(ac.fromBufferAttribute(nor, at(t + 2)));
        expect(face.dot(n), o.name).toBeGreaterThan(0);
      }
    });
  });

  it("setLid move a lâmina de cima; o teclado só aparece com ela quase no fim", () => {
    const m = model();
    const keys = m.root.getObjectByName("celular-teclas")!;
    m.setLid(0);
    expect(m.lid.position.y).toBe(0);
    expect(keys.visible).toBe(false);
    m.setLid(1);
    expect(m.lid.position.y).toBeCloseTo(SLIDER.travel, 9);
    expect(keys.visible).toBe(true);
  });

  it("as teclas de cima sobem com a lâmina; as numéricas não", () => {
    const m = model();
    const v = new THREE.Vector3();
    m.setLid(0);
    const ok0 = m.keyTop("ok", v).y;
    const five0 = m.keyTop("5", v).y;
    m.setLid(1);
    expect(m.keyTop("ok", v).y - ok0).toBeCloseTo(SLIDER.travel, 9);
    expect(m.keyTop("5", v).y).toBeCloseTo(five0, 9);
    expect(m.keyTop("ok", v).z).toBeCloseTo(UPPER_FRONT + SLIDER.keyTop, 9);
    expect(m.keyTop("5", v).z).toBeCloseTo(LOWER_FRONT + SLIDER.keyTop, 9);
  });

  it("apertar uma tecla de cima afunda só os vértices dela, e volta", () => {
    const m = model();
    const blade = m.lid.children.find((o) => o instanceof THREE.Mesh && o.name === "celular-lamina") as THREE.Mesh;
    const pos = blade.geometry.getAttribute("position");
    const snap = () => Float32Array.from({ length: pos.count }, (_, i) => pos.getZ(i));
    const rest = snap();
    m.setKey("softR", 1);
    const now = snap();
    let moved = 0;
    let deepest = 0;
    for (let i = 0; i < now.length; i++) {
      if (rest[i] - now[i] > 1e-7) moved += 1;
      deepest = Math.max(deepest, rest[i] - now[i]);
    }
    expect(deepest).toBeCloseTo(SLIDER.keyTravel, 6);
    expect(moved).toBeGreaterThan(10);
    expect(moved).toBeLessThan(pos.count / 8);
    m.setKey("softR", 0);
    expect(Array.from(snap())).toEqual(Array.from(rest));
  });

  it("os cantos da tela medem o tamanho da tela e a pergunta 'aberto' não mexe no aparelho", () => {
    const m = model();
    m.setLid(0);
    const out = [0, 1, 2, 3].map(() => new THREE.Vector3());
    m.screenCorners(out, 1);
    expect(out[0].distanceTo(out[1])).toBeCloseTo(SLIDER.screen.w, 6);
    expect(out[0].distanceTo(out[3])).toBeCloseTo(SLIDER.screen.h, 6);
    expect(out[0].y).toBeGreaterThan(out[3].y);
    expect(out[1].x).toBeGreaterThan(out[0].x);
    expect(m.lid.position.y).toBe(0);
    const closedTop = m.screenCorners(out)[0].y;
    expect(m.screenCorners(out, 1)[0].y - closedTop).toBeCloseTo(SLIDER.travel, 9);
  });

  it("o ponto do polegar anda com a lâmina", () => {
    const m = model();
    const v = new THREE.Vector3();
    m.setLid(0);
    const y0 = m.lidEdge(v).y;
    m.setLid(1);
    expect(m.lidEdge(v).y - y0).toBeCloseTo(SLIDER.travel, 9);
    expect(v.z).toBeCloseTo(UPPER_FRONT, 9);
  });

  it("dispose solta o aparelho e descarta as geometrias", () => {
    const m = model();
    const parent = new THREE.Group();
    parent.add(m.root);
    const geos = new Set<THREE.BufferGeometry>();
    m.root.traverse((o) => o instanceof THREE.Mesh && geos.add(o.geometry));
    let disposed = 0;
    for (const g of geos) g.addEventListener("dispose", () => (disposed += 1));
    m.dispose();
    expect(m.root.parent).toBeNull();
    expect(disposed).toBe(geos.size);
  });
});

describe("slider · pegadas do polegar", () => {
  const pose = (lid: number, raise: number, flick: number) => ({ phone: { lid, raise, flick, aim: "", presses: [] } }) as unknown as HandsPose;
  const lift = LTHUMB.tip * 0.92;

  it("empurrando e puxando, a polpa fica no ponto da lâmina e anda com ela; esperando, um pouco acima", () => {
    const m = model();
    const s = createThumbSolver(THREE);
    const out = new THREE.Vector3();
    const edge = new THREE.Vector3();
    m.setLid(0);
    s.target(pose(0, 0.5, 0), m, out);
    expect(out.z).toBeCloseTo(m.lidEdge(edge).z + lift + LTHUMB.hover, 9);
    m.setLid(0.5);
    s.target(pose(0.5, 1, 0.5), m, out);
    expect(out.distanceTo(m.lidEdge(edge).setZ(edge.z + lift))).toBeLessThan(1e-9);
    const opening = out.y;
    m.setLid(0.2);
    s.target(pose(0.2, 1, 0), m, out);
    expect(out.z).toBeCloseTo(m.lidEdge(edge).z + lift, 9);
    expect(out.y).toBeLessThan(opening);
  });

  it("aberto, volta ao descanso do lado do D-pad, em cima da lâmina", () => {
    const m = model();
    const s = createThumbSolver(THREE);
    const out = new THREE.Vector3();
    m.setLid(1);
    s.target(pose(1, 1, 0), m, out);
    expect(out.y).toBeGreaterThan(-SLIDER.h / 2 + SLIDER.travel);
    expect(out.z).toBeGreaterThan(UPPER_FRONT);
  });
});

describe("slider · na base e no debug", () => {
  it("na base, o pé encosta no tampo do carregador sem afundar", () => {
    const base = 0.014;
    const { y } = PHONE_SEAT.local;
    const c = Math.cos(PHONE_SEAT.lean);
    const s = Math.sin(PHONE_SEAT.lean);
    const backCorner = y - (SLIDER.h / 2) * c + LOWER_BACK * s;
    expect(backCorner).toBeGreaterThanOrEqual(base - 0.001);
    expect(backCorner).toBeLessThan(base + 0.002);
  });

  it("o flip só vem com o debug ligado", () => {
    expect(phoneKindFrom("?debug=1&celular=flip")).toBe("flip");
    expect(phoneKindFrom("?debug=1")).toBe("slider");
  });
});
