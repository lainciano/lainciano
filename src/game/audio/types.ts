import type { SurfaceMaterial } from "../world/surfaces";

/** Sons nomeados que o puzzle e os objetos pedem (`ActApi.sfx`); nome desconhecido não toca nada. */
export type GameSfxName =
  | "knock"
  | "key"
  | "unlock"
  | "force"
  | "buzz"
  | "tick"
  | "wind"
  // Episódio 1 (T5d)
  | "latido"
  | "gaveta"
  | "roda"
  | "portinhola"
  | "chaleira"
  | "fosforo"
  | "agua"
  | "fita"
  | "impressora"
  | "campainha"
  | "tique"
  // a chave na porta (gravação do dono, 07/12)
  | "chave-porta"
  | "chave-nao-gira";

/**
 * Superfície de áudio que as camadas e a sessão enxergam (contrato §3, completada na T13). Tudo procedural
 * (WebAudio, `game-audio.ts`): o dono, produtor, troca cada som por stems/gravações nos PONTOS DE TROCA marcados lá.
 * Mudo sem escolha de som no site, em modo leitura e antes do primeiro gesto do visitante.
 */
export type GameAudio = {
  /** Um passo sobre `surface`; `scale` (0..2) é o peso do passo (agachado leve, correndo forte). */
  step(surface: SurfaceMaterial, scale?: number): void;
  /** Ruído de objeto (`pick`, `drop`, `knock`) conforme o material. */
  object(material: SurfaceMaterial, kind: "pick" | "drop" | "knock"): void;
  /** Ambiência da sala (zumbido da lâmpada na calma; mais grave e presente na tensão). */
  room(level: "calm" | "tension"): void;
  /** O tempo lá fora em laço (T5d): cigarras, silêncio (elas param de uma vez) ou chuva. */
  weather(state: "cigarras" | "silencio" | "chuva"): void;
  /**
   * Onde o ouvido está (F6), por quadro com o tempo de jogo: a chuva muda com a zona (aberta na varanda, abafada na
   * portaria, rumor nos quartos) e respira (calma, rajada, trovão); a trilha da sala cruza para a da zona nova.
   */
  listen(layer: string, x: number, z: number, dt: number): void;
  /** Momento do episódio que a trilha marca (`fim` = 04:44, `lembranca` = a viagem); `null` volta ao normal. */
  moment(m: "apagao" | "suspense" | "fim" | "lembranca" | null): void;
  /** Som nomeado do puzzle (`knock|key|unlock|force`). */
  sfx(name: string): void;
  /** Clique do botão da lanterna. */
  flashClick(): void;
  /** Tecla do celular afundou (`key:<nome>` do rig das mãos). */
  phoneKey(key: string): void;
  /** Papel sendo aberto no leitor. */
  paper(): void;
  /** Trilha baixa (sentado no sofá): o jogo inteiro cai a ~45 %; `false` volta. */
  hush(on: boolean): void;
  /** Volume do jogo (0..1, `settings.volume`), aplicado ao vivo. */
  setVolume(volume: number): void;
  /** O mundo parou (controles R17): o volume abaixa em 0,3 s; `false` volta. */
  pause(on: boolean): void;
  /** Aba escondida: o zumbido sai e o contexto dorme. */
  suspend(): void;
  resume(): void;
  /**
   * F1 (vida): avisa quando o trovão da chuva cai (força 0..1), para o relâmpago da camada vir junto. Devolve o
   * cancelamento. Opcional: áudio sem chuva (ou mudo) nunca chama.
   */
  onThunder?(listener: (strength: number) => void): () => void;
  /** Solta nós e escutas (fim da sessão). Idempotente. */
  dispose(): void;
};

/** Áudio que não faz nada (testes, mundos sem som). */
export const silentAudio: GameAudio = {
  step() {},
  object() {},
  room() {},
  weather() {},
  listen() {},
  moment() {},
  sfx() {},
  flashClick() {},
  phoneKey() {},
  paper() {},
  hush() {},
  setVolume() {},
  pause() {},
  suspend() {},
  resume() {},
  dispose() {},
};
