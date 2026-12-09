/**
 * Textos do Episódio 1 "A reserva" (spec 2026-12-05-episodio-1-design.md, com a espinha de 05/12: sem represa).
 * RASCUNHO: o dono reescreve com a voz dele (D12). Falas e legendas com ortografia de frase; rótulos em minúsculas.
 * Nenhuma data real aparece (emenda 7): "esta noite", "hoje".
 */

/** A tela de reservas do computador (CriptaOS em repouso). `{nome}` vira o nome escrito no livro (Observador, §8). */
export const RESERVA = {
  title: "reservas · grande hotel das águas",
  lines: ["hóspede: 0451", "nome: {nome}", "quarto: 12", "chegada: esta noite", "reservado por: o Vigia"],
  noName: "—",
} as const;

/** O cartão de registro preso no picote da impressora. */
export const CARTAO_REGISTRO = "Cartão de registro · hóspede 0451 · quarto 12 · chegada: esta noite. Assinatura: ________";

/** Livro de rondas: sete noites, cada uma termina com a hora. As do Vigia-cachorro ficam no meio do banal (§5.3 c). */
export const RONDAS: readonly { night: number; lines: readonly string[] }[] = [
  { night: 1, lines: ["Portas da ala norte fechadas.", "Goteira da copa: balde trocado.", "O Vigia não quis entrar.", "02:10."] },
  { night: 2, lines: ["Lâmpada do balcão piscando, apertei.", "Enchi a tigela do Vigia.", "Grilos até tarde.", "03:05."] },
  { night: 3, lines: ["Relógio adiantado dois minutos, acertei.", "Chuva fraca.", "01:40."] },
  { night: 4, lines: ["O Vigia latiu para a alameda às 2. Não era nada.", "A pedra do isqueiro está no fim.", "02:30."] },
  { night: 5, lines: ["Ninguém.", "A impressora puxou uma folha sozinha. Mau contato.", "03:50."] },
  { night: 6, lines: ["Deixei a reserva pronta.", "A mestra fica com o Vigia.", "04:20."] },
  { night: 7, lines: ["04:44."] },
];

/**
 * Da noite 2 em diante (Episódio 2 §5): uma página solta no fim do livro de rondas, em outra caneta, com os quartos da
 * ala. RASCUNHO.
 */
export const RONDAS_ALA: readonly string[] = [
  "página solta, outra caneta",
  "",
  "noite 2 · o 9 pediu café às 3h",
  "noite 3 · o 11 deixou a luz acesa",
  "noite 3 · o 12 trancado por dentro · ninguém lá · a janela da sacada estava aberta",
  "noite 5 · o 10 fumou na sacada",
];

/** O cartão no gancho da mestra, no quadro de chaves. */
export const CARTAO_MESTRA = "fica com o Vigia";

/** O bilhete da gaveta (emenda 9): não explica. */
export const BILHETE_GAVETA = "04:44. Era a hora de ir.";

/** A plaqueta da coleira, de perto. */
export const PLAQUETA = "VIGIA";

/**
 * A secretária eletrônica: três mensagens gravadas pelo Vigia (noites 1, 4 e 7; voz do dono, D12: troca por arquivo).
 * Dão fatos, nunca soluções. A 7ª corta no meio da frase.
 */
export const MENSAGENS: readonly { id: string; night: number; text: string }[] = [
  {
    id: "m1",
    night: 1,
    text: "Grande Hotel das Águas, boa noite. A portaria fica aberta a noite inteira. Se for chegar tarde, a chave está no quadro. O cachorro é da casa; ele não morde, só olha.",
  },
  {
    id: "m4",
    night: 4,
    text: "Sou eu de novo. Quarta noite. Anoto a hora toda vez que fecho a ronda, é mania. O Vigia não quis entrar de novo. Deixei a tigela cheia.",
  },
  { id: "m7", night: 7, text: "Se você está ouvindo isso, você chegou. Eu parei o relógio porque era a hora de ir, e o" },
];

/** Falas curtas de resposta (só o necessário; legendas de som entre colchetes). */
export const FALAS = {
  portaTrancada: "Trancada.",
  chave12NaoGira: "A chave entra e não gira.",
  mestraGira: "A chave gira.",
  relogioParado: "Parado. Os pesos estão no alto.",
  portinholaTrancada: "A portinhola tem fechadura.",
  gavetaTrancada: "Um cadeado de quatro rodas.",
  ganchoLimpo: "O gancho 12 é o único sem pó.",
  semFogo: "Precisa de fogo.",
  acenderAgora: "acender agora?",
  sentarAcender: "sentar e acender",
  isqueiroNaMao: "[o isqueiro na mão; a pedra está dura]",
  faisca: "[só faísca]",
  fitaFim: "[a fita chia e para]",
  tique: "[tique-taque]",
  chuva: "[chuva no telhado]",
  latido: "[um latido]",
  cigarras: "[os grilos param]",
} as const;

/** Rótulos dos verbos (minúsculas). */
export const VERBOS = {
  ler: "ler",
  olhar: "olhar",
  pegar: "pegar",
  abrir: "abrir",
  ouvir: "ouvir",
  voltar: "voltar a fita",
  escrever: "escrever",
  encher: "encher",
  despejar: "despejar",
  acender: "acender",
  coar: "coar",
  beber: "beber",
  chamar: "chamar",
  carinho: "fazer carinho",
  soltar: "soltar a chave",
  sentar: "sentar",
  entrar: "entrar",
  lembrar: "lembrar a noite 3",
  tentar: "tentar a porta",
  sentarPc: "sentar ao computador",
} as const;

/** O cartão do fecho (espinha: sem jardim alagado; diz a noite e a hora). */
export const FECHO = { title: "Pernoite: A reserva · fim do episódio 1", line: "noite 1 · {hora}", continuar: "continuar andando pela portaria", site: "voltar ao site", proxima: "a noite seguinte" } as const;

/** A chegada da noite 2 (Episódio 2 §4, ≈ 35 s, pulável): legendas de som; o mundo não explica. RASCUNHO. */
export const CHEGADA = [
  "[chuva fina, já parando]",
  "[a alameda das palmeiras, mais curta que da outra vez]",
  "[o Vigia sentado na varanda, de frente. Abana o rabo uma vez]",
  "[o portãozinho não bate: está amarrado com barbante]",
] as const;
