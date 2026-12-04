import { useSwipeClose } from "./useSwipeClose";

/**
 * Cartão do exame (T9): título e texto do objeto na mão e a saída. Fecha com E, ⌫ ou botão direito (o Esc é do
 * navegador e nunca é rótulo); o botão serve ao toque e ao mouse. Não rouba o foco ao abrir (o teclado segue na
 * cena); quem fecha devolve o foco à casca. Rótulos por props. Em toque (`showKeys` falso) o botão não mostra glifos de tecla
 * e o cartão fecha também arrastando para baixo (tocar fora do objeto não fecha: girar não pode fechar sem querer).
 */
export default function ExamineCard({ title, text, closeLabel, showKeys, onClose }: { title: string; text: string; closeLabel: string; showKeys: boolean; onClose: () => void }) {
  const swipe = useSwipeClose(onClose);
  return (
    <>
      <div data-game-veil aria-hidden="true" />
      <section
        data-game-examine
        aria-label={title}
        {...swipe}
        // o botão direito fecha também sobre o cartão (o palco, que é quem o ouve, está embaixo)
        onPointerDown={(e) => {
          if (e.button === 2) onClose();
        }}
        onContextMenu={(e) => e.preventDefault()}
      >
        <h2>{title}</h2>
        <p>{text}</p>
        <button type="button" className="focus-ring" onClick={onClose}>
          {showKeys && <kbd>E</kbd>}
          {showKeys && <kbd>⌫</kbd>}
          <span>{closeLabel}</span>
        </button>
      </section>
    </>
  );
}
