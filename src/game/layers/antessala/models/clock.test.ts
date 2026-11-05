import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { CLOCK, CLOCK_TIME, handAngles, handGeometry, handRotation, RELIC_SEAT, RING_PROFILE, ringGeometry } from "./clock";
import { CLOCK_SIZE } from "./walls";

/** Ângulo horário (graus, a partir das 12) da ponta mais distante do eixo de uma geometria de ponteiro girada por `rz`. */
function tipAngle(geo: THREE.BufferGeometry, rz: number): { deg: number; length: number } {
  const pos = geo.getAttribute("position");
  let best = { x: 0, y: 0, d: -1 };
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const d = Math.hypot(x, y);
    if (d > best.d) best = { x, y, d };
  }
  const x = best.x * Math.cos(rz) - best.y * Math.sin(rz);
  const y = best.x * Math.sin(rz) + best.y * Math.cos(rz);
  return { deg: ((Math.atan2(x, y) * 180) / Math.PI + 360) % 360, length: best.d };
}

describe("relógio · ângulos dos ponteiros", () => {
  it("04:44 → hora 142°, minuto 264° (sentido horário a partir das 12)", () => {
    const a = handAngles(CLOCK_TIME.hour, CLOCK_TIME.minute);
    expect(a.hour).toBeCloseTo(142, 9);
    expect(a.minute).toBeCloseTo(264, 9);
  });

  it("hora arbitrária: a hora anda com os minutos e os segundos, o minuto com os segundos", () => {
    const a = handAngles(10, 10, 30);
    expect(a.hour).toBeCloseTo(305.25, 9);
    expect(a.minute).toBeCloseTo(63, 9);
    expect(handAngles(3, 0, 30).hour).toBeCloseTo(90.25, 9);
  });

  it("os marcos: 12:00 e 6:30 e a volta das 24 h", () => {
    expect(handAngles(12, 0)).toEqual({ hour: 0, minute: 0 });
    expect(handAngles(0, 0)).toEqual({ hour: 0, minute: 0 });
    const half = handAngles(6, 30);
    expect(half.hour).toBeCloseTo(195, 9);
    expect(half.minute).toBeCloseTo(180, 9);
    expect(handAngles(16, 44).hour).toBeCloseTo(142, 9);
    expect(handAngles(23, 59, 59.999).minute).toBeLessThan(360);
  });

  it("o giro do ponteiro leva a ponta para o ângulo horário certo (04:44 na peça de verdade)", () => {
    const a = handAngles(CLOCK_TIME.hour, CLOCK_TIME.minute);
    const hour = tipAngle(handGeometry(THREE, "hour"), handRotation(a.hour));
    const minute = tipAngle(handGeometry(THREE, "minute"), handRotation(a.minute));
    expect(hour.deg).toBeCloseTo(142, 6);
    expect(minute.deg).toBeCloseTo(264, 6);
    // a ponta de cada um tem o comprimento dele (o dos minutos é maior)
    expect(hour.length).toBeCloseTo(CLOCK.hand.hour, 6);
    expect(minute.length).toBeCloseTo(CLOCK.hand.minute, 6);
    expect(minute.length).toBeGreaterThan(hour.length);
  });

  it("sem giro o ponteiro aponta para as 12", () => {
    expect(tipAngle(handGeometry(THREE, "minute"), handRotation(0)).deg).toBeCloseTo(0, 6);
    expect(tipAngle(handGeometry(THREE, "hour"), handRotation(90)).deg).toBeCloseTo(90, 6);
  });
});

describe("relógio · medidas", () => {
  it("o mostrador cabe na cabeça e os ponteiros cabem no mostrador", () => {
    expect(CLOCK.hole).toBeLessThan(CLOCK.head.r);
    expect(CLOCK.hand.minute).toBeLessThan(CLOCK.hole);
    expect(CLOCK.dialZ).toBeLessThan(CLOCK.head.depth);
    for (const z of CLOCK.hand.z) expect(z).toBeGreaterThan(CLOCK.dialZ);
    expect(CLOCK.hand.z[1]).toBeGreaterThan(CLOCK.hand.z[0]);
  });

  it("a cabeça e a caixa cabem na largura e na altura declaradas", () => {
    expect(2 * CLOCK.head.r).toBeLessThanOrEqual(CLOCK_SIZE.w + 1e-9);
    expect(CLOCK.head.cy + CLOCK.head.r + 0.058).toBeLessThanOrEqual(CLOCK_SIZE.h + 1e-9);
    expect(CLOCK.head.depth).toBeLessThanOrEqual(CLOCK_SIZE.d);
  });

  it("o pêndulo balança dentro da abertura e a bola passa acima do compartimento da relíquia", () => {
    const P = CLOCK.pendulum;
    const swing = 0.12; // rad, bem mais que o balanço de um regulador
    expect(Math.sin(swing) * (P.rod + P.bobR) + P.bobR).toBeLessThan(CLOCK.opening.w / 2);
    const bobBottom = P.pivotY - P.rod - P.bobR;
    expect(bobBottom).toBeGreaterThan(RELIC_SEAT.y + 0.04);
    expect(P.pivotY).toBeLessThan(CLOCK.opening.y1 + 0.03);
  });

  it("a portinhola cobre a abertura com folga de milímetros", () => {
    expect(CLOCK.door.w).toBeGreaterThan(CLOCK.opening.w);
    expect(CLOCK.door.w - CLOCK.opening.w).toBeLessThan(0.006);
    expect(CLOCK.door.h).toBeLessThanOrEqual(CLOCK.opening.y1 - CLOCK.opening.y0);
  });
});

describe("relógio · aro de latão", () => {
  it("todos os triângulos olham para fora do corte do aro (com FrontSide o aro não some)", () => {
    const g = ringGeometry(THREE);
    const pos = g.getAttribute("position");
    const nor = g.getAttribute("normal");
    const ix = g.index!;
    // centro do corte do aro no plano (raio, eixo); o eixo do aro é +z depois do rotateX
    const rc = RING_PROFILE.reduce((s, p) => s + p[0], 0) / RING_PROFILE.length;
    const ac = RING_PROFILE.reduce((s, p) => s + p[1], 0) / RING_PROFILE.length;
    const P = (i: number) => new THREE.Vector3(pos.getX(i), pos.getY(i), pos.getZ(i));
    expect(ix.count / 3).toBe(72);
    for (let t = 0; t < ix.count; t += 3) {
      const [a, b, c] = [ix.getX(t), ix.getX(t + 1), ix.getX(t + 2)];
      const cross = new THREE.Vector3().crossVectors(P(b).sub(P(a)), P(c).sub(P(a)));
      const centroid = P(a).add(P(b)).add(P(c)).multiplyScalar(1 / 3);
      const radial = Math.hypot(centroid.x, centroid.y);
      // do centro do corte para o triângulo: (radial - rc) no plano xy, (z - ac) no eixo
      const out = new THREE.Vector3((centroid.x / radial) * (radial - rc), (centroid.y / radial) * (radial - rc), centroid.z - ac);
      expect(cross.dot(out), `triângulo ${t / 3}`).toBeGreaterThan(0);
      const n = new THREE.Vector3();
      for (const i of [a, b, c]) n.add(new THREE.Vector3(nor.getX(i), nor.getY(i), nor.getZ(i)));
      expect(n.dot(out), `normal do triângulo ${t / 3}`).toBeGreaterThan(0);
    }
  });
});
