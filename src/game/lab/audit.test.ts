import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import { auditGeometry, auditModel, coplanarPairs } from "./audit";
import { disposeModel } from "./dispose";

const plain = () => new THREE.MeshPhongMaterial();

/** Caixa (m) com a face de índice `face` (0..5, 2 triângulos cada) invertida: troca a ordem dos vértices. */
function boxWithFlippedFace(face: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(0.1, 0.1, 0.1);
  const ix = g.getIndex()!;
  for (let t = face * 2; t < face * 2 + 2; t++) {
    const b = ix.getX(t * 3 + 1);
    ix.setX(t * 3 + 1, ix.getX(t * 3 + 2));
    ix.setX(t * 3 + 2, b);
  }
  return g;
}

const plane = (w: number, h: number, y = 0) => {
  const g = new THREE.PlaneGeometry(w, h);
  g.rotateX(-Math.PI / 2); // normal +y
  g.translate(0, y, 0);
  return g;
};

describe("auditGeometry", () => {
  it("caixa com um triângulo invertido: winding.length 1 (a face inteira invertida: 2)", () => {
    const g = new THREE.BoxGeometry(0.1, 0.1, 0.1);
    const ix = g.getIndex()!;
    const b = ix.getX(1);
    ix.setX(1, ix.getX(2));
    ix.setX(2, b);
    expect(auditGeometry(g).winding.length).toBe(1);
    expect(auditGeometry(boxWithFlippedFace(0)).winding.length).toBe(2);
    expect(auditGeometry(new THREE.BoxGeometry(0.1, 0.1, 0.1)).winding.length).toBe(0);
  });

  it("normais fora do comprimento 1 são listadas", () => {
    const g = new THREE.BoxGeometry(0.1, 0.1, 0.1);
    g.getAttribute("normal").setXYZ(0, 2, 0, 0);
    expect(auditGeometry(g).normals).toContain(0);
  });

  it("plano solto de 10×10 cm: espessura zero (2 triângulos); caixa de 1 cm: nada", () => {
    expect(auditGeometry(plane(0.1, 0.1)).zeroThickness.length).toBe(2);
    expect(auditGeometry(new THREE.BoxGeometry(0.1, 0.1, 0.01)).zeroThickness.length).toBe(0);
  });

  it("triângulo pequeno (< 1 cm²) não conta; sólido grande fechado não conta", () => {
    expect(auditGeometry(plane(0.01, 0.01)).zeroThickness.length).toBe(0);
    expect(auditGeometry(new THREE.BoxGeometry(1, 1, 1)).zeroThickness.length).toBe(0);
  });

  it("duas folhas costas com costas a 2 cm contam como espessura (face de trás a ≤ 4 cm)", () => {
    const top = plane(0.1, 0.1, 0.02);
    const back = plane(0.1, 0.1, 0);
    const ix = back.getIndex()!;
    for (let t = 0; t < ix.count; t += 3) {
      const b = ix.getX(t + 1);
      ix.setX(t + 1, ix.getX(t + 2));
      ix.setX(t + 2, b);
    }
    const n = back.getAttribute("normal");
    for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
    const merged = new THREE.BufferGeometry();
    const parts = [top, back];
    const pos: number[] = [];
    const nor: number[] = [];
    const idx: number[] = [];
    let base = 0;
    for (const p of parts) {
      pos.push(...Array.from(p.getAttribute("position").array));
      nor.push(...Array.from(p.getAttribute("normal").array));
      for (let i = 0; i < p.getIndex()!.count; i++) idx.push(p.getIndex()!.getX(i) + base);
      base += p.getAttribute("position").count;
    }
    merged.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    merged.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    merged.setIndex(idx);
    expect(auditGeometry(merged).zeroThickness.length).toBe(0);
  });
});

describe("coplanarPairs", () => {
  const at = (id: string, y: number) => ({ id, g: plane(0.1, 0.1, y), m: new THREE.Matrix4() });
  it("planos coincidentes deslocados 0,2 mm: um par", () => {
    expect(coplanarPairs([at("a", 0), at("b", 0.0002)])).toEqual([["a", "b"]]);
  });
  it("deslocados 2 mm: nenhum", () => {
    expect(coplanarPairs([at("a", 0), at("b", 0.002)])).toEqual([]);
  });
  it("usa a matriz de cada malha e ignora planos que só se tocam na borda", () => {
    const a = at("a", 0);
    const b = { id: "b", g: plane(0.1, 0.1, 0), m: new THREE.Matrix4().makeTranslation(0.1, 0, 0) };
    expect(coplanarPairs([a, b])).toEqual([]);
    const c = { id: "c", g: plane(0.1, 0.1, 0), m: new THREE.Matrix4().makeTranslation(0.05, 0.0001, 0) };
    expect(coplanarPairs([a, c])).toEqual([["a", "c"]]);
  });
  it("faces opostas coladas (livro sobre a mesa) não são z-fighting", () => {
    const g = plane(0.1, 0.1, 0);
    const flip = new THREE.Matrix4().makeRotationX(Math.PI);
    expect(coplanarPairs([{ id: "a", g, m: new THREE.Matrix4() }, { id: "b", g: plane(0.1, 0.1, 0), m: flip }])).toEqual([]);
  });
});

describe("auditModel", () => {
  const item = (r: ReturnType<typeof auditModel>, name: string) => r.items.find((i) => i.item === name)!;

  /** Malha com `n` triângulos (n/2 quadrados soltos espaçados, sem se tocar). */
  const heavy = (n: number) => {
    const pos: number[] = [];
    for (let i = 0; i < n; i++) pos.push(i, 0, 0, i + 0.5, 0, 0, i, 0.5, 0);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return new THREE.Mesh(g, plain());
  };

  it("2100 triângulos na classe herói: `classe` falha com 2100 > 2000", () => {
    const r = auditModel(heavy(2100), { id: "x", class: "heroi" });
    expect(item(r, "classe").ok).toBe(false);
    expect(item(r, "classe").detail).toBe("2100 > 2000");
    expect(r.ok).toBe(false);
  });

  it("as chamadas de desenho também contam contra a classe", () => {
    const g = new THREE.Group();
    for (let i = 0; i < 5; i++) g.add(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), plain()));
    const r = auditModel(g, { id: "x", class: "heroi" });
    expect(item(r, "classe").ok).toBe(false);
    expect(item(r, "classe").detail).toContain("5 > 4");
    expect(item(auditModel(g, { id: "x", class: "movel" }), "classe").detail).toContain("5 > 4");
  });

  it("casca: o teto de chamadas é materiais + vidros", () => {
    const g = new THREE.Group();
    const m = plain();
    const glass = new THREE.MeshPhongMaterial({ transparent: true });
    for (let i = 0; i < 2; i++) g.add(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), m));
    g.add(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), glass));
    expect(item(auditModel(g, { id: "x", class: "casca" }), "classe").ok).toBe(true); // 3 chamadas ≤ 2 materiais + 1 vidro
    g.add(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), m));
    expect(item(auditModel(g, { id: "x", class: "casca" }), "classe").ok).toBe(false); // 4 > 3
  });

  it("tamanho: a caixa a ±2 % do declarado (cm)", () => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.1, 0.05), plain());
    expect(item(auditModel(mesh, { id: "x", class: "mesa", size: [20, 10, 5] }), "tamanho").ok).toBe(true);
    expect(item(auditModel(mesh, { id: "x", class: "mesa", size: [20, 10.5, 5] }), "tamanho").ok).toBe(false);
    expect(item(auditModel(mesh, { id: "x", class: "mesa" }), "tamanho").ok).toBe(true);
  });

  it("textura: ≤ 256 px e potência de 2", () => {
    const tex = (w: number, h = w) => {
      const t = new THREE.Texture();
      t.image = { width: w, height: h };
      return t;
    };
    const make = (t: THREE.Texture) => new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshPhongMaterial({ map: t }));
    expect(item(auditModel(make(tex(256)), { id: "x", class: "mesa" }), "textura").ok).toBe(true);
    expect(item(auditModel(make(tex(512)), { id: "x", class: "mesa" }), "textura").ok).toBe(false);
    expect(item(auditModel(make(tex(100)), { id: "x", class: "mesa" }), "textura").ok).toBe(false);
    expect(item(auditModel(make(tex(256, 100)), { id: "x", class: "mesa" }), "textura").ok).toBe(false);
  });

  it("brilho: nó interativo precisa de ao menos um material com emissivo só dele", () => {
    const shared = new THREE.MeshPhongMaterial();
    const a = new THREE.Mesh<THREE.BoxGeometry, THREE.Material>(new THREE.BoxGeometry(0.1, 0.1, 0.1), shared);
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), shared);
    a.userData.interactive = true;
    b.userData.interactive = true;
    const g = new THREE.Group();
    g.add(a, b);
    expect(item(auditModel(g, { id: "x", class: "mesa" }), "brilho").ok).toBe(false);
    b.material = new THREE.MeshPhongMaterial();
    a.material = new THREE.MeshPhongMaterial();
    expect(item(auditModel(g, { id: "x", class: "mesa" }), "brilho").ok).toBe(true);
    a.material = new THREE.MeshBasicMaterial();
    expect(item(auditModel(g, { id: "x", class: "mesa" }), "brilho").ok).toBe(false);
    expect(item(auditModel(new THREE.Group(), { id: "x", class: "mesa" }), "brilho").ok).toBe(true);
  });

  it("lote: malha que o lote não aceita (instanciada) só passa se for dynamic/interactive", () => {
    const inst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), plain(), 2);
    const g = new THREE.Group();
    g.add(inst);
    expect(item(auditModel(g, { id: "x", class: "mesa" }), "lote").ok).toBe(false);
    inst.userData.dynamic = true;
    expect(item(auditModel(g, { id: "x", class: "mesa" }), "lote").ok).toBe(true);
  });

  it("a caixa limpa passa em tudo", () => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.1, 0.05), plain());
    const r = auditModel(mesh, { id: "x", class: "mesa", size: [20, 10, 5] });
    expect(r.items.map((i) => i.item)).toEqual(["winding", "normais", "coplanar", "espessura", "classe", "tamanho", "textura", "brilho", "lote"]);
    expect(r.ok).toBe(true);
  });
});

/** Junta geometrias indexadas numa só (posição + normal). */
function mergeAll(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const idx: number[] = [];
  let base = 0;
  for (const p of parts) {
    pos.push(...Array.from(p.getAttribute("position").array));
    nor.push(...Array.from(p.getAttribute("normal").array));
    for (let i = 0; i < p.getIndex()!.count; i++) idx.push(p.getIndex()!.getX(i) + base);
    base += p.getAttribute("position").count;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

describe("achados da revisão da V0.1.2", () => {
  const it1 = (r: ReturnType<typeof auditModel>, name: string) => r.items.find((i) => i.item === name)!;

  it("coplanar dentro da MESMA malha (geometria fundida): um par", () => {
    const merged = mergeAll([plane(0.1, 0.1, 0), plane(0.1, 0.1, 0.0002)]);
    expect(coplanarPairs([{ id: "a", g: merged, m: new THREE.Matrix4() }])).toEqual([["a", "a"]]);
    // triângulos vizinhos da mesma superfície só se tocam na borda: sem par
    expect(coplanarPairs([{ id: "a", g: plane(0.1, 0.1, 0), m: new THREE.Matrix4() }])).toEqual([]);
  });

  it("faces opostas só brigam se um dos materiais for DoubleSide", () => {
    const flip = new THREE.Matrix4().makeRotationX(Math.PI);
    const mk = (ds: boolean) => [
      { id: "a", g: plane(0.1, 0.1, 0), m: new THREE.Matrix4(), doubleSided: ds },
      { id: "b", g: plane(0.1, 0.1, 0), m: flip, doubleSided: false },
    ];
    expect(coplanarPairs(mk(false))).toEqual([]);
    expect(coplanarPairs(mk(true))).toEqual([["a", "b"]]);
  });

  it("espessura: folha dupla colada (frente + verso soldados) = 2; aleta presa na quina de uma caixa = só a aleta", () => {
    const back = plane(0.1, 0.1, 0);
    const ix = back.getIndex()!;
    for (let t = 0; t < ix.count; t += 3) {
      const b = ix.getX(t + 1);
      ix.setX(t + 1, ix.getX(t + 2));
      ix.setX(t + 2, b);
    }
    const n = back.getAttribute("normal");
    for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
    expect(auditGeometry(mergeAll([plane(0.1, 0.1, 0), back])).zeroThickness.length).toBe(2);

    const fin = new THREE.PlaneGeometry(0.1, 0.1);
    fin.rotateX(-Math.PI / 2);
    fin.translate(0.1, 0.05, 0); // x de 0,05 a 0,15 no plano do topo da caixa de 10 cm
    const box = new THREE.BoxGeometry(0.1, 0.1, 0.1);
    expect(auditGeometry(box).zeroThickness.length).toBe(0);
    expect(auditGeometry(mergeAll([box, fin])).zeroThickness.length).toBe(2);
  });

  it("cada item traz `count`", () => {
    const r = auditModel(new THREE.Mesh(boxWithFlippedFace(0), plain()), { id: "x", class: "mesa" });
    expect(it1(r, "winding").count).toBe(2);
    expect(it1(r, "classe").count).toBe(0);
    const heavyInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), plain(), 200);
    heavyInst.userData.dynamic = true;
    const rc = auditModel(heavyInst, { id: "x", class: "heroi" });
    expect(it1(rc, "classe").detail).toBe("2400 > 2000"); // InstancedMesh conta o que a GPU desenha
    expect(it1(rc, "classe").count).toBe(400);
  });

  it("tamanho: o maior entre 2 % e 0,05 cm (não a soma)", () => {
    const mk = (cm: number) => new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.1, cm / 100), plain());
    expect(it1(auditModel(mk(0.2535), { id: "x", class: "mesa", size: [20, 10, 0.2] }), "tamanho").ok).toBe(false);
    expect(it1(auditModel(mk(0.25), { id: "x", class: "mesa", size: [20, 10, 0.2] }), "tamanho").ok).toBe(true);
  });

  it("lote não se aplica ao jogador (a mão nunca entra no lote estático)", () => {
    const sk = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), plain(), 1);
    expect(it1(auditModel(sk, { id: "x", class: "jogador" }), "lote").ok).toBe(true);
  });

  it("disposeModel chama os labDispose do modelo e depois o drain", () => {
    const order: string[] = [];
    const root = new THREE.Group();
    const child = new THREE.Group();
    child.userData.labDispose = () => order.push("filho");
    root.add(child);
    root.userData.labDispose = () => {
      throw new Error("falha isolada");
    };
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    disposeModel(root, () => order.push("drain"));
    quiet.mockRestore();
    expect(order).toEqual(["filho", "drain"]);
  });
});
