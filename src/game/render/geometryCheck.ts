import type * as THREE from "three";

/**
 * Conferência de geometria feita à mão (usada pelos testes): o `FrontSide` só desenha a face cuja normal geométrica (o
 * produto vetorial da ordem dos vértices) concorda com a normal que a luz usa. Se discordam, a peça some de um lado e a
 * luz sai invertida do outro (foi o erro da B10 e da B11). Devolve os índices dos triângulos que discordam.
 * `skip` pula triângulos degenerados (área ~0), que não desenham nada.
 */
export function wrongWinding(_three: typeof THREE, geo: THREE.BufferGeometry): number[] {
  return wrongWindingOf(geo);
}

/** O mesmo que `wrongWinding`, sem precisar do `three` em tempo de execução (a auditoria do laboratório). */
export function wrongWindingOf(geo: THREE.BufferGeometry): number[] {
  const pos = geo.getAttribute("position");
  const nor = geo.getAttribute("normal");
  const ix = geo.getIndex();
  const count = ix ? ix.count : pos.count;
  const bad: number[] = [];
  for (let t = 0; t < count; t += 3) {
    const [a, b, c] = ix ? [ix.getX(t), ix.getX(t + 1), ix.getX(t + 2)] : [t, t + 1, t + 2];
    const ux = pos.getX(b) - pos.getX(a);
    const uy = pos.getY(b) - pos.getY(a);
    const uz = pos.getZ(b) - pos.getZ(a);
    const vx = pos.getX(c) - pos.getX(a);
    const vy = pos.getY(c) - pos.getY(a);
    const vz = pos.getZ(c) - pos.getZ(a);
    const cx = uy * vz - uz * vy;
    const cy = uz * vx - ux * vz;
    const cz = ux * vy - uy * vx;
    if (cx * cx + cy * cy + cz * cz < 1e-14) continue;
    const ax = nor.getX(a) + nor.getX(b) + nor.getX(c);
    const ay = nor.getY(a) + nor.getY(b) + nor.getY(c);
    const az = nor.getZ(a) + nor.getZ(b) + nor.getZ(c);
    if (cx * ax + cy * ay + cz * az <= 0) bad.push(t / 3);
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
