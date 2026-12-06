import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import type { MaterialKit } from "../render/materials";
import { createHands, type Hands } from "./hands";

// `hands.poses.json` guarda onde as 10 pontas de dedo ficam em cada pose (câmera na origem): toda pose tem de pôr as
// pontas a ≤ 2 mm de lá. Foi regravado na F4 (06/12, pegada anatômica): `CRIPTA_POSES_NOVAS=1 pnpm exec vitest run
// src/game/player/handsPose.test.ts` regrava depois de uma mudança de pose intencional.

const TOL = 0.002;
const SNAPSHOT = resolve(__dirname, "hands.poses.json");

function setup() {
  const kit: MaterialKit = {
    phong: (o) => new THREE.MeshPhongMaterial(o),
    basic: (o) => new THREE.MeshBasicMaterial(o),
    baked: (m: THREE.Material) => m,
    texture: () => new THREE.CanvasTexture(undefined as unknown as HTMLCanvasElement),
    dispose: () => {},
  };
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(62, 1.6, 0.02, 60);
  scene.add(camera);
  return { scene, hands: createHands(THREE, kit, camera, scene, { seed: 1, reduced: false, still: false, flashOn: true, phoneKind: "flip" }) };
}

type Grab = (name: string) => void;
/** Roteiro que passa por toda pose: repouso, ociosas, clique, guardar, passo, mira, agachar, alcançar, inércia e o celular inteiro. */
function script(hands: Hands, grab: Grab) {
  const step = (s: number, i: Parameters<Hands["debug"]["step"]>[1] = {}) => hands.debug.step(s, i);
  grab("repouso");
  hands.debug.forceIdle("regrip");
  step(0.22);
  grab("ociosa-regrip");
  step(1.5);
  hands.debug.forceIdle("sway");
  step(0.5);
  grab("ociosa-sway");
  step(2);
  hands.debug.forceIdle("adjust");
  step(0.5);
  grab("ociosa-adjust");
  step(2);
  hands.toggleFlash();
  step(0.05);
  grab("clique-polegar");
  step(0.5);
  hands.toggleFlash();
  step(0.5);
  step(0.3, { panel: true });
  grab("guardando");
  step(0.6, { panel: true });
  grab("guardada");
  step(0.2, {});
  grab("sacando");
  step(1, {});
  step(0.4, { moving: true, bob: 1.3 });
  grab("andando");
  step(0.4, { moving: true, run: true, bob: 2.2 });
  grab("correndo");
  step(0.5, { aiming: true });
  grab("mirando");
  step(0.5, { crouch: true });
  grab("agachado");
  step(0.5);
  hands.reach();
  step(0.15);
  grab("alcance");
  step(1);
  step(0.12, { yawRate: 3, pitchRate: -1 });
  grab("inercia");
  step(1);
  hands.phone("open");
  step(0.2);
  grab("phone-open-subindo");
  step(0.3);
  grab("phone-open-tampa");
  step(0.7);
  grab("phone-hold");
  for (const key of ["ok", "5", "softR", "down"] as const) {
    hands.press(key);
    step(0.1);
    grab(`press-${key}`);
    step(1.5);
  }
  grab("phone-hold-descanso");
  hands.phone("close");
  step(0.15);
  grab("phone-close-tampa");
  step(0.25);
  grab("phone-close-descendo");
  step(1);
  grab("fim");
}

function capture() {
  const { hands, scene } = setup();
  const out: Record<string, number[][]> = {};
  const v = new THREE.Vector3();
  script(hands, (name) => {
    scene.updateMatrixWorld(true);
    out[name] = hands.debug.rig().tips.map((t) => t.getWorldPosition(v).toArray().map((n) => Math.round(n * 1e6) / 1e6));
  });
  return out;
}

/** Maior raio de ponta (F4: polpa do polegar da direita, 8,3 mm, e dedos engrossados × 1,24) × escala da mão, mais 2 mm da simplificação. */
const TIP_REACH = 0.0087 * 1.12 + 0.002;

describe("mãos · poses iguais às da versão por grupos (± 2 mm)", () => {
  it("as 10 pontas de dedo de cada pose ficam onde estavam", () => {
    const now = capture();
    if (process.env.CRIPTA_POSES_NOVAS) writeFileSync(SNAPSHOT, JSON.stringify(now, null, 2) + "\n");
    const before = JSON.parse(readFileSync(SNAPSHOT, "utf8")) as Record<string, number[][]>;
    expect(Object.keys(now)).toEqual(Object.keys(before));
    for (const name of Object.keys(before)) {
      expect(now[name].length, name).toBe(10);
      before[name].forEach((p, i) => {
        const d = Math.hypot(p[0] - now[name][i][0], p[1] - now[name][i][1], p[2] - now[name][i][2]);
        expect(d, `${name} ponta ${i}`).toBeLessThanOrEqual(TOL);
      });
    }
  });

  it("a malha acompanha: em cada pose há vértice desenhado (com os ossos aplicados) em volta de cada ponta", { timeout: 60_000 }, () => {
    const { hands, scene } = setup();
    const skins: THREE.SkinnedMesh[] = [];
    scene.traverse((o) => o instanceof THREE.SkinnedMesh && skins.push(o));
    const [right, left] = ["mao-direita-malha", "mao-esquerda-malha"].map((n) => skins.find((m) => m.name === n) as THREE.SkinnedMesh);
    const v = new THREE.Vector3();
    const tip = new THREE.Vector3();
    script(hands, (name) => {
      scene.updateMatrixWorld(true);
      hands.debug.rig().tips.forEach((t, i) => {
        const mesh = i < 5 ? right : left;
        t.getWorldPosition(tip);
        let nearest = Infinity;
        const count = mesh.geometry.getAttribute("position").count;
        for (let k = 0; k < count; k++) nearest = Math.min(nearest, mesh.getVertexPosition(k, v).applyMatrix4(mesh.matrixWorld).distanceTo(tip));
        expect(nearest, `${name} ponta ${i}`).toBeLessThanOrEqual(TIP_REACH);
      });
    });
  });
});
