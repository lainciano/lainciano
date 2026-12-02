/**
 * Densidade de texel (arte 3.3, só debug): px de textura por metro numa face contra px do render target por metro
 * na distância atual. Puro, para rodar em node.
 */

/** Px de textura por metro de superfície. */
export const texelDensity = (texPx: number, faceMeters: number): number => (faceMeters > 0 ? texPx / faceMeters : 0);

/** Px do render target por metro a `distance` m, com FOV vertical em graus e `lines` linhas (480 no jogo). */
export function screenDensity(distance: number, fovV: number, lines: number): number {
  const height = 2 * Math.max(distance, 1e-6) * Math.tan((fovV * Math.PI) / 360);
  return lines / height;
}

export type DensityBand = "sem" | "baixa" | "ok" | "alta";

/** Cor de cada faixa na sobreposição (hex do three; a legenda do painel usa tokens). */
export const BAND_COLOR: Record<DensityBand, number> = { sem: 0x555555, baixa: 0xc0230f, ok: 0x4f9a63, alta: 0xd8a032 };

/** "ok" = textura entre metade e o dobro da densidade da tela (a regra "destoa em mais de 2×" da arte 3.3). */
export function densityBand(texel: number, screen: number): DensityBand {
  if (!(texel > 0)) return "sem";
  const ratio = texel / screen;
  if (ratio < 0.5) return "baixa";
  if (ratio > 2) return "alta";
  return "ok";
}
