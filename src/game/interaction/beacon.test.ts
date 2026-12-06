import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { BEACON, beaconLevel, createBeacon } from "./beacon";

describe("a luz que chama", () => {
  it("respira devagar entre o mínimo e o máximo, de média distância", () => {
    const levels = Array.from({ length: 40 }, (_, i) => beaconLevel(4, i * 0.2, false));
    expect(Math.min(...levels)).toBeGreaterThanOrEqual(BEACON.min - 1e-6);
    expect(Math.max(...levels)).toBeLessThanOrEqual(BEACON.max + 1e-6);
    expect(Math.max(...levels) - Math.min(...levels)).toBeGreaterThan(0.1);
  });

  it("some de perto (o aviso assume) e muito longe", () => {
    expect(beaconLevel(0.5, 0, false)).toBe(0);
    expect(beaconLevel(BEACON.far + 1, 0, false)).toBe(0);
  });

  it("movimento reduzido: fixo", () => {
    expect(beaconLevel(4, 0, true)).toBeCloseTo(BEACON.still);
    expect(beaconLevel(4, 3, true)).toBeCloseTo(BEACON.still);
  });

  it("segue o alvo e entra devagar; sem alvo, apaga", () => {
    const b = createBeacon(THREE, () => false);
    const target = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.3));
    target.name = "relogio";
    target.position.set(2, 1, 0);
    b.set(target);
    const eye = new THREE.Vector3(-2, 1.6, 0);
    b.update(0.1, Math.PI / 2 / BEACON.rate, eye);
    const first = b.state().opacity;
    b.update(1.5, Math.PI / 2 / BEACON.rate, eye);
    expect(b.state()).toMatchObject({ target: "relogio" });
    expect(b.state().opacity).toBeGreaterThan(first);
    expect(b.root.position.x).toBeLessThan(2);
    b.set(null);
    b.update(0.1, 0, eye);
    expect(b.root.visible).toBe(false);
    b.dispose();
  });
});
