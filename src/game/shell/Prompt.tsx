import type { CSSProperties } from "react";

/**
 * Aviso de interação (T9): uma linha pequena sob a mira, só com o objeto mirado e ao alcance. Sem caixa pesada:
 * a tecla (E, ou "segure E"), o verbo e, nos objetos de segurar, o anel de progresso. Ilha da casca: os rótulos
 * descem por props (nada de copy.ts aqui) e nenhum módulo lazy importa o react-dom. No segurar por toque (T12) o
 * aviso sobe para cima do dedo (`at`), onde o anel é visto apesar da mão.
 */
type Props = {
  text: string | null;
  keyLabel: string;
  progress: number | null;
  at?: { x: number; y: number } | null;
  /** O que a região viva diz agora (controles R22); `seq` faz o mesmo texto repetido ser dito de novo. */
  announcement?: { text: string; seq: number } | null;
};

export default function Prompt({ announcement = null, ...props }: Props) {
  return (
    <>
      <Line {...props} />
      {/* região viva sempre montada (o leitor de tela só ouve mudanças numa região que já existia) */}
      <div data-game-announce className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement && <span key={announcement.seq}>{announcement.text}</span>}
      </div>
    </>
  );
}

function Line({ text, keyLabel, progress, at = null }: Omit<Props, "announcement">) {
  // O contêiner existe sempre (a casca o espera como camada); sem texto fica vazio e o CSS o esconde (:empty).
  if (!text) return <div data-game-prompt />;
  const ring = progress !== null;
  return (
    // segurar por toque (T12): o aviso e o anel vão para cima do dedo (posição em px do palco), não sob a mira
    <div data-game-prompt data-hold={ring ? "" : undefined} data-at={at ? "" : undefined} style={at ? ({ "--at-x": `${at.x}px`, "--at-y": `${at.y}px` } as CSSProperties) : undefined}>
      {ring && (
        <svg data-game-ring viewBox="0 0 20 20" aria-hidden="true" focusable="false">
          <circle className="track" cx="10" cy="10" r="7" />
          <circle className="fill" cx="10" cy="10" r="7" pathLength="1" style={{ strokeDashoffset: 1 - Math.min(1, Math.max(0, progress)) }} />
        </svg>
      )}
      <kbd>{keyLabel}</kbd>
      <span>{text}</span>
    </div>
  );
}
