import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { closePose, fitPage, pageFace, readClose, readDistance } from "./readPage";
import { readingPose, poseLookingAt } from "./focusPanel";
import type { FocusPanel } from "../layers/types";

describe("leitura em zoom (06/12)", () => {
  it("a face com texto é a mais fina, virada para o olho", () => {
    // papel deitado: o fino é o Y; olho acima
    expect(pageFace([0.2, 0.004, 0.3], [0, 0, 0], [0, 0.5, 0.2])).toEqual({ axis: 1, sign: 1 });
    // bilhete na porta (fino em Z), olho do lado de trás
    expect(pageFace([0.15, 0.2, 0.003], [0, 0, 0], [0, 0, -1])).toEqual({ axis: 2, sign: -1 });
  });

  it("a folha cabe na face sem distorcer", () => {
    const f = fitPage(0.4, 0.28, 760 / 1000);
    expect(f.h).toBeCloseTo(0.28 * 0.92);
    expect(f.w / f.h).toBeCloseTo(0.76);
    expect(fitPage(0.1, 1, 2).w).toBeCloseTo(0.092);
  });

  it("a distância do close cresce com o objeto, com teto e piso", () => {
    expect(readDistance(0.03)).toBe(0.14);
    expect(readDistance(0.3)).toBeCloseTo(0.345);
    expect(readDistance(2)).toBe(0.42);
  });

  it("a pose de cima olha para o centro da página, recuada para o lado de quem olha", () => {
    const p = closePose({ x: 0, y: 1, z: 0 }, { x: 0, z: 2 }, 0.3, 0.1);
    expect(p.position).toEqual([0, 1.3, 0.1]);
    expect(p.target).toEqual([0, 1, 0]);
  });

  it("o olhar passeia paralelo à página e a roda aproxima", () => {
    const pos: [number, number, number] = [0, 1.3, 0.1];
    const tgt: [number, number, number] = [0, 1, 0];
    const base = poseLookingAt(pos, tgt);
    const moved = readingPose(pos, tgt, { x: 0.05, y: 0 }, 0);
    // para a direita de quem olha (olhando para -Z, a direita é +X): mesma inclinação
    expect(moved.x).toBeCloseTo(0.05);
    expect(moved.pitch).toBeCloseTo(base.pitch);
    expect(moved.yaw).toBeCloseTo(base.yaw);
    const near = readingPose(pos, tgt, { x: 0, y: 0 }, 0.5);
    expect(near.y).toBeCloseTo(1.15);
    expect(near.z).toBeCloseTo(0.05);
  });

  it("E só age quando o papel tem o que fazer; R abre a versão em texto; o close marca lido", () => {
    let panel: FocusPanel | null = null;
    const read = vi.fn();
    const noteRead = vi.fn();
    const root = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.004, 0.3));
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(0, 1, 1);
    const doc = { id: "b", title: "bilhete", text: "olá" };
    readClose({ focus: (p) => (panel = p), read, noteRead }, THREE, camera, { id: "b", root, label: "bilhete", doc: () => doc });
    expect(noteRead).toHaveBeenCalledWith(doc);
    expect(panel!.read).toBeDefined();
    expect(panel!.pieces[0].tap).toBe(false);
    panel!.act("pagina", {} as never);
    expect(read).not.toHaveBeenCalled();
    panel!.text!({} as never);
    expect(read).toHaveBeenCalledWith(doc, { clean: true });
    // com formulário (o livro de hóspedes), E abre o leitor para assinar
    const form = { ...doc, form: { kind: "guestbook" as const, name: null, sign: () => undefined } };
    readClose({ focus: (p) => (panel = p), read, noteRead }, THREE, camera, { id: "l", root, label: "livro", doc: () => form, paint: false });
    panel!.act("pagina", {} as never);
    expect(read).toHaveBeenLastCalledWith(form);
  });
});
