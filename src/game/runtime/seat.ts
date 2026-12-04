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

const rad = (deg: number) => (deg * Math.PI) / 180;

/** Limites de olhar sentado (controles R9): yaw em torno da frente do assento; pitch próprio. */
export const SEAT_LIMITS = { yaw: rad(100), pitchMin: rad(-45), pitchMax: rad(60) } as const;

export type Look = { yaw: number; pitch: number };

/**
 * Aplica o giro `delta` ao olhar `from` de quem está sentado de frente para `front` (yaw). Quem está fora do limite
 * (olhar pego no meio do giro ao sentar) não salta para dentro: só pode voltar.
 */
export function clampSeatLook(from: Look, delta: Look, front: number): Look {
  const rel = Math.atan2(Math.sin(from.yaw - front), Math.cos(from.yaw - front));
  const within = (value: number, now: number, lo: number, hi: number) => Math.min(Math.max(hi, now), Math.max(Math.min(lo, now), value));
  const next = within(rel + delta.yaw, rel, -SEAT_LIMITS.yaw, SEAT_LIMITS.yaw);
  return { yaw: from.yaw + (next - rel), pitch: within(from.pitch + delta.pitch, from.pitch, SEAT_LIMITS.pitchMin, SEAT_LIMITS.pitchMax) };
}
