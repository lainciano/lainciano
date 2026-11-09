/**
 * Vigia o "sentado" do jogador: avisa só quando muda (sentou/levantou). Quem levanta andando, por rota ou por teleporte
 * zera `seated` dentro do controlador, sem aviso; a sessão compara por quadro e devolve a trilha ao volume normal.
 */
export type SeatWatch = {
  /** Um quadro com o estado atual. */
  update(seated: boolean): void;
  /** Fim da camada/sessão: se ainda estava sentado, avisa que levantou. */
  reset(): void;
};

export function createSeatWatch(onChange: (seated: boolean) => void): SeatWatch {
  let last = false;
  return {
    update(seated) {
      if (seated === last) return;
      last = seated;
      onChange(seated);
    },
    reset() {
      if (!last) return;
      last = false;
      onChange(false);
    },
  };
}
