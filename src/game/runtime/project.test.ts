import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { projectPoint } from "./project";

function camera(fov = 60, aspect = 16 / 9) {
  const cam = new THREE.PerspectiveCamera(fov, aspect, 0.05, 50);
  cam.position.set(0, 0, 0);
  cam.updateMatrixWorld();
  return cam;
}

describe("projectPoint", () => {
  it("câmera na origem olhando −z: o ponto (0, 0, −2) cai no centro e está à frente", () => {
    const r = projectPoint(camera(), [0, 0, -2]);
    expect(r.inFront).toBe(true);
    expect(r.x).toBeCloseTo(0, 6);
    expect(r.y).toBeCloseTo(0, 6);
  });

  it("ponto atrás da câmera: inFront falso", () => {
    expect(projectPoint(camera(), [0, 0, 2]).inFront).toBe(false);
  });

  it("ponto na borda do FOV horizontal: x = 1 ± 0,01 (e −1 do outro lado; acima do centro y > 0)", () => {
    const fov = 60;
    const aspect = 16 / 9;
    const tanH = Math.tan(THREE.MathUtils.degToRad(fov) / 2) * aspect;
    const cam = camera(fov, aspect);
    expect(projectPoint(cam, [tanH * 3, 0, -3]).x).toBeCloseTo(1, 2);
    expect(projectPoint(cam, [-tanH * 3, 0, -3]).x).toBeCloseTo(-1, 2);
    expect(projectPoint(cam, [0, 0.5, -3]).y).toBeGreaterThan(0);
  });

  it("acompanha a pose da câmera (yaw de 90° à esquerda põe um ponto em −x no centro)", () => {
    const cam = camera();
    cam.rotation.set(0, Math.PI / 2, 0, "YXZ");
    cam.updateMatrixWorld();
    const r = projectPoint(cam, [-4, 0, 0]);
    expect(r.inFront).toBe(true);
    expect(r.x).toBeCloseTo(0, 5);
  });
});
