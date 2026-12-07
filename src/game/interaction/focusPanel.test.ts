import * as THREE from "three";
import { describe, expect, it } from "vitest";
import type { FocusPanel } from "../layers/types";
import type { MaterialKit } from "../render/materials";
import type { SaveApi } from "../save/store";
import { createFocus, FOCUS } from "./focusPanel";

function setup(coarse: boolean) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, 1, 0.01, 10);
  const kit = { basic: (o: THREE.MeshBasicMaterialParameters) => new THREE.MeshBasicMaterial(o) } as unknown as MaterialKit;
  const root = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshBasicMaterial());
  root.position.set(0, 0, -1);
  scene.add(root);
  const said: string[] = [];
  let closed = 0;
  const focus = createFocus({
    three: THREE,
    scene,
    camera,
    kit,
    save: { get: () => ({}) } as unknown as SaveApi,
    say: (l) => said.push(l.text),
    sfx: () => {},
    setPose: () => {},
    reduced: () => true,
    coarse: () => coarse,
    onClose: () => {
      closed += 1;
    },
  });
  const panel: FocusPanel = {
    id: "teste",
    pose: { position: [0, 0, 0], target: [0, 0, -1] },
    pieces: [{ id: "a", root, label: "peça a", tap: true }],
    start: "a",
    act: () => {},
  };
  return { focus, panel, said, closed: () => closed };
}

describe("painel de foco · saída no toque (R15)", () => {
  it("swipe(79) não fecha; swipe(80) fecha (toque)", () => {
    const t = setup(true);
    t.focus.open(t.panel);
    expect(t.focus.state().closable).toBe(true);
    t.focus.swipe(FOCUS.swipeClose - 1);
    expect(t.focus.state().open).toBe(true);
    t.focus.swipe(FOCUS.swipeClose);
    expect(t.focus.state().open).toBe(false);
    expect(t.closed()).toBe(1);
  });

  it("tocar fora de qualquer peça não fecha", () => {
    const t = setup(true);
    t.focus.open(t.panel);
    t.focus.tap(0.9, 0.9);
    expect(t.focus.state().open).toBe(true);
  });

  it("arrasto para baixo que começa fora das peças fecha no toque (80 px somados)", () => {
    const t = setup(true);
    t.focus.open(t.panel);
    expect(t.focus.press(0.9, 0.9)).toBe(false);
    for (let i = 0; i < 7; i++) t.focus.drag(0, 10);
    expect(t.focus.state().open).toBe(true);
    t.focus.drag(0, 10);
    expect(t.focus.state().open).toBe(false);
  });

  it("sem toque: não há botão (closable falso) e o arrasto não fecha", () => {
    const t = setup(false);
    t.focus.open(t.panel);
    expect(t.focus.state().closable).toBe(false);
    t.focus.swipe(500);
    expect(t.focus.state().open).toBe(true);
  });

  it("a 1ª fala diz como sair, uma vez só, conforme o ponteiro", () => {
    const touch = setup(true);
    touch.focus.open(touch.panel);
    expect(touch.said[0]).toContain("arrastar para baixo");
    touch.focus.open(touch.panel);
    expect(touch.said[1]).not.toContain("arrastar");
    const keys = setup(false);
    keys.focus.open(keys.panel);
    expect(keys.said[0]).toContain("⌫");
  });
});

describe("painel de foco · leitura em close (06/12)", () => {
  it("o olhar tem limite, a roda aproxima e o R chama a versão em texto", () => {
    const t = setup(false);
    let texted = 0;
    t.focus.open({ ...t.panel, read: { pan: 0.05, zoom: 0.5 }, text: () => (texted += 1) });
    t.focus.update(1);
    t.focus.look(10_000, 0);
    t.focus.update(1);
    const cam = t.focus.state().camera!;
    expect(cam.x).toBeCloseTo(0.05);
    t.focus.zoom(-1);
    t.focus.zoom(-1);
    t.focus.update(1);
    expect(t.focus.state().camera!.z).toBeCloseTo(-0.24);
    t.focus.text();
    expect(texted).toBe(1);
  });

  it("no toque, tocar na página sem ação abre a versão em texto", () => {
    const t = setup(true);
    let texted = 0;
    t.focus.open({ ...t.panel, pieces: [{ ...t.panel.pieces[0], tap: false }], read: { pan: 0.05, zoom: 0.5 }, text: () => (texted += 1) });
    t.focus.update(1);
    t.panel.pieces[0].root.updateWorldMatrix(true, false);
    t.focus.tap(0, 0);
    expect(texted).toBe(1);
  });

  it("painel de peças (sem read) ignora o olhar", () => {
    const t = setup(false);
    t.focus.open(t.panel);
    t.focus.update(1);
    t.focus.look(500, 0);
    t.focus.update(1);
    expect(t.focus.state().camera?.x ?? 0).toBeCloseTo(0);
  });
});
