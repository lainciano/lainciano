import type { Ep1State } from "./episode";

/**
 * Condução por sinais no mundo (achado do dono, 06/12: "difícil entrar na sala e saber o que fazer"; proposta aceita:
 * sem texto de objetivo). A partir do estado do episódio, `guideBeat` diz qual é o próximo ponto que o mundo chama:
 * o objeto que ganha o brilho lento (a luz chama), o fato que o Vigia vai olhar (e onde anda, se já confia) e o som que
 * vem de lá quando o ponto muda. Puro: a camada liga ao brilho, ao cachorro e às legendas.
 *
 * Ordem do episódio: chamar o Vigia (ensina o segurar E logo no começo, na varanda) → a reserva na tela → o gancho 12
 * vazio → o relógio parado → as rondas (04:44) → o cadeado → a chave do relógio → a portinhola → a chave 12; aí o
 * relógio anda e a chuva vem (o ponto fica vazio enquanto ela não chega); depois a água na tigela, a confiança, a
 * mestra na coleira e a porta norte. O café e o cigarro são livres: nunca são chamados.
 */

export type Beat = {
  /** Id estável (muda = o mundo chama de novo). */
  id: string;
  /** O objeto interativo que ganha o brilho lento. */
  object: string;
  /** O fato que o Vigia olha quando chamado (ids de `FACT_PLACE`); null = ele não aponta. */
  fact: string | null;
  /** Legenda de som que vem do ponto quando ele muda (o mundo chama). */
  sound?: string;
  /** Som do jogo que toca junto (receitas do `audio/`). */
  sfx?: string;
};

/** Fato visto quando a pessoa chama o Vigia a 1ª vez (não entra na ordem do "chamar"). */
export const CALLED_FACT = "vigia";

/** Segundos sem progresso até o Vigia olhar (e andar, se confia) para o ponto, de novo a cada intervalo. */
export const GUIDE = { idle: 40, again: 45 } as const;

export function guideBeat(s: Ep1State): Beat | null {
  if (s.ended || s.north) return null;
  const seen = (f: string) => s.seen.includes(f);
  if (!seen(CALLED_FACT)) return { id: "vigia", object: "cachorro", fact: null, sound: "[o Vigia ergue a cabeça e fica olhando você]", sfx: "ganido" };
  if (!s.key12) {
    if (!seen("reserva")) return { id: "reserva", object: "monitor", fact: "reserva", sound: "[o monitor do balcão chia e acende]", sfx: "buzz" };
    if (!seen("gancho12")) return { id: "gancho12", object: "quadro-chaves", fact: "gancho12", sound: "[uma chave balança no quadro e bate na madeira]", sfx: "key" };
    if (!seen("relogio")) return { id: "relogio", object: "relogio", fact: "relogio", sound: "[o relógio alto estala por dentro]", sfx: "tick" };
    if (!seen("rondas") && !s.drawer) return { id: "rondas", object: "rondas", fact: "rondas", sound: "[uma página do livro de rondas vira sozinha]" };
    if (!s.drawer) return { id: "cadeado", object: "cadeado", fact: "gaveta", sound: "[o cadeado da gaveta tilinta]", sfx: "roda" };
    if (!s.clockKey) return { id: "gaveta", object: "gaveta", fact: "gaveta" };
    return { id: "relogio-chave", object: "relogio", fact: "relogio", sound: "[o relógio alto estala por dentro]", sfx: "tick" };
  }
  // a chave 12 saiu: o relógio anda, a chuva vem; o ponto espera por ela
  if (!s.rain) return null;
  if (s.trust < 1 && !s.bowl) return s.water ? { id: "tigela", object: "tigela", fact: "tigela", sound: "[o Vigia lambe a tigela vazia na varanda]" } : { id: "agua", object: "filtro", fact: "tigela", sound: "[o filtro da copa pinga]", sfx: "agua" };
  if (s.trust < 3) return { id: "confianca", object: "cachorro", fact: null };
  if (!s.master) return { id: "mestra", object: "cachorro", fact: "coleira", sound: "[a plaqueta da coleira tilinta]", sfx: "key" };
  return { id: "porta", object: "porta-norte", fact: "chave12-nao-gira", sound: "[a porta norte bate no trinco com o vento]", sfx: "knock" };
}
