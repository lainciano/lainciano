import type * as THREE from "three";

/**
 * Conferência de geometria feita à mão (usada pelos testes): o `FrontSide` só desenha a face cuja normal geométrica (o
 * produto vetorial da ordem dos vértices) concorda com a normal que a luz usa. Se discordam, a peça some de um lado e a
 * luz sai invertida do outro (foi o erro da B10 e da B11). Devolve os índices dos triângulos que discordam.
 * `skip` pula triângulos degenerados (área ~0), que não desenham nada.
 */
export function wrongWinding(three: typeof THREE, geo: THREE.BufferGeometry): number[] {
  const pos = geo.getAttribute("position");
  const nor = geo.getAttribute("normal");
  const ix = geo.getIndex();
  const count = ix ? ix.count : pos.count;
  const bad: number[] = [];
  const P = (i: number) => new three.Vector3(pos.getX(i), pos.getY(i), pos.getZ(i));
  for (let t = 0; t < count; t += 3) {
    const [a, b, c] = ix ? [ix.getX(t), ix.getX(t + 1), ix.getX(t + 2)] : [t, t + 1, t + 2];
    const cross = new three.Vector3().crossVectors(P(b).sub(P(a)), P(c).sub(P(a)));
    if (cross.lengthSq() < 1e-14) continue;
    const avg = new three.Vector3();
    for (const i of [a, b, c]) avg.add(new three.Vector3(nor.getX(i), nor.getY(i), nor.getZ(i)));
    if (cross.dot(avg) <= 0) bad.push(t / 3);
  }
  return bad;
}

/** Normais com comprimento 1 (±tol) em todos os vértices que algum triângulo usa (os soltos não desenham nada). */
export function nonUnitNormals(geo: THREE.BufferGeometry, tol = 1e-3): number[] {
  const nor = geo.getAttribute("normal");
  const ix = geo.getIndex();
  const used = ix ? new Set(Array.from({ length: ix.count }, (_, k) => ix.getX(k))) : null;
  const bad: number[] = [];
  for (let i = 0; i < nor.count; i++) {
    if (used && !used.has(i)) continue;
    if (Math.abs(Math.hypot(nor.getX(i), nor.getY(i), nor.getZ(i)) - 1) > tol) bad.push(i);
  }
  return bad;
}
