import type * as THREE from "three";
import type { V3 } from "./registry";

/**
 * Régua em cm (só debug): traços de 1 cm, longos a cada 10 cm, ao longo da largura (no chão da caixa) e da altura
 * (no canto de trás). Os números ficam no painel; aqui só a geometria.
 */
export type Tick = { cm: number; long: boolean };

export function rulerTicks(extentM: number): Tick[] {
  const cm = Math.floor(extentM * 100 + 1e-6);
  const out: Tick[] = [];
  for (let i = 0; i <= cm; i++) out.push({ cm: i, long: i % 10 === 0 });
  return out;
}

const SHORT = 0.006;
const LONG = 0.02;

/** Régua da caixa de `size` (m) centrada na origem: horizontal em x e vertical em y, ambas a partir do canto. */
export function buildRuler(T: typeof THREE, size: V3, color: number): THREE.LineSegments {
  const [w, h, d] = size;
  const x0 = -w / 2;
  const y0 = -h / 2;
  const z = d / 2 + 0.01;
  const pts: number[] = [];
  const seg = (a: V3, b: V3) => pts.push(...a, ...b);
  seg([x0, y0, z], [x0 + Math.floor(w * 100) / 100, y0, z]);
  for (const t of rulerTicks(w)) seg([x0 + t.cm / 100, y0, z], [x0 + t.cm / 100, y0 - (t.long ? LONG : SHORT), z]);
  seg([x0, y0, z], [x0, y0 + Math.floor(h * 100) / 100, z]);
  for (const t of rulerTicks(h)) seg([x0, y0 + t.cm / 100, z], [x0 - (t.long ? LONG : SHORT), y0 + t.cm / 100, z]);
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(pts, 3));
  const line = new T.LineSegments(geo, new T.LineBasicMaterial({ color, depthTest: false }));
  line.name = "regua";
  line.renderOrder = 10;
  return line;
}
