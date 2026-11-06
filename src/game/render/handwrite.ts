import type { Rng } from "./paint";

/** A letra à mão do leitor e dos livros: módulo pequeno, separado de `paper.ts` para que o pincel do papel siga lazy só do leitor. */

export type Pen = { family: string; size: number; ink: string; r: Rng };

/** Espaçamento entre letras (a serifa condensada do site, escrita à mão, pede um respiro a mais). */
export const TRACK = 1.04;

/**
 * Uma linha à mão: a mão tem humor por palavra (a base sobe ou desce, a inclinação e o peso da pena mudam) e jeito
 * por letra (tremor, tamanho, pressão); a base deriva ao longo da linha e o espaço entre palavras anda ao acaso. As
 * posições vêm da medida do trecho inteiro (com kerning), nunca de letras soltas somadas. Devolve a largura escrita.
 */
export function handwrite(g: CanvasRenderingContext2D, line: string, x: number, baseline: number, pen: Pen, extra: { slope: number; ink?: string } = { slope: 0 }): number {
  const { r, size } = pen;
  g.font = `italic ${size}px ${pen.family}`;
  g.textBaseline = "alphabetic";
  const x0 = x + (r() - 0.5) * 5;
  let walk = 0;
  let prefix = "";
  for (const word of line.split(" ")) {
    const startX = x0 + g.measureText(prefix).width * TRACK + walk;
    const wordY = (r() - 0.5) * size * 0.09;
    const wordSlant = (r() - 0.5) * 0.07;
    const wordScale = 0.97 + r() * 0.06;
    const wordPress = 0.8 + r() * 0.2;
    const chars = Array.from(word);
    chars.forEach((ch, i) => {
      const before = g.measureText(chars.slice(0, i).join("")).width * TRACK;
      const cx = startX + before + (r() - 0.5) * 0.8;
      g.save();
      g.translate(cx, baseline + (cx - x0) * extra.slope + wordY + (r() - 0.5) * size * 0.04);
      g.rotate(-0.05 + wordSlant + (r() - 0.5) * 0.04);
      g.scale(wordScale * (0.97 + r() * 0.06), wordScale * (0.97 + r() * 0.07));
      // a pena começa a palavra pesada e vai aliviando
      g.globalAlpha = Math.min(1, wordPress * (0.88 + r() * 0.12) + (i === 0 ? 0.08 : 0));
      g.fillStyle = extra.ink ?? pen.ink;
      g.fillText(ch, 0, 0);
      if (r() < 0.05) {
        g.globalAlpha = 0.3;
        g.fillText(ch, 0.9, 0.7);
      }
      g.restore();
    });
    prefix += `${word} `;
    // o espaço entre palavras só cresce (a mão alarga, nunca amassa uma palavra na outra)
    walk += (0.05 + r() * 0.55) * size * 0.1;
  }
  g.globalAlpha = 1;
  return g.measureText(line).width * TRACK;
}
