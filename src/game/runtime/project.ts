/**
 * Projeção de pontos do mundo na tela (fotografia §6, infra de prova de composição): pura sobre as matrizes da câmera
 * (as `elements` de three, em coluna), sem importar `three`. NDC: x e y em [-1, 1] dentro do quadro, y para cima.
 * Atrás da câmera (`w ≤ 0`) o ponto não tem posição de tela: `inFront` falso e x/y/z em 0, nunca um valor espelhado.
 */
export type V3 = readonly [number, number, number];
export type ProjectCamera = {
  readonly matrixWorldInverse: { readonly elements: ArrayLike<number> };
  readonly projectionMatrix: { readonly elements: ArrayLike<number> };
};
export type Projected = { x: number; y: number; z: number; inFront: boolean };

export function projectPoint(camera: ProjectCamera, p: V3): Projected {
  const v = camera.matrixWorldInverse.elements;
  const m = camera.projectionMatrix.elements;
  const ex = v[0] * p[0] + v[4] * p[1] + v[8] * p[2] + v[12];
  const ey = v[1] * p[0] + v[5] * p[1] + v[9] * p[2] + v[13];
  const ez = v[2] * p[0] + v[6] * p[1] + v[10] * p[2] + v[14];
  const cx = m[0] * ex + m[4] * ey + m[8] * ez + m[12];
  const cy = m[1] * ex + m[5] * ey + m[9] * ez + m[13];
  const cz = m[2] * ex + m[6] * ey + m[10] * ez + m[14];
  const cw = m[3] * ex + m[7] * ey + m[11] * ez + m[15];
  if (!(cw > 0)) return { x: 0, y: 0, z: 0, inFront: false };
  return { x: cx / cw, y: cy / cw, z: cz / cw, inFront: true };
}
