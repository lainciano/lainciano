/**
 * Textos da Antessala. Regra do dono (04/11): legendas, falas e textos de documento com ortografia correta (maiúscula
 * no início da frase, acentos); rótulos de interface (verbos do aviso, nomes de lugar e de item) em minúsculas.
 *
 * As frases da bíblia entram LITERAIS (só a maiúscula de começo de frase); o resto é RASCUNHO, curto, e só vira texto
 * de jogo depois do ok do dono (risco R8: nada de inventar história). A casca (B8) ainda não liga nenhum destes: as
 * interações dos objetos são da B16 e a porta norte, da B17.
 */

/** Da bíblia (§7), literais. */
export const BIBLIA = {
  sms: "Bem-vindo à rede.",
  chapeu: "Um chapéu preto. Alguém aqui dizia o próprio nome devagar.",
  allstar: "O cadarço de um está desamarrado, como se alguém tivesse acabado de tirar.",
  caneca: "Café. Frio.",
  canecaMorna: "Café. Morno.",
  leitor: "Saldo: 1 relíquia · acesso liberado",
  muda: "Para regar quando voltar · TK",
  placa: "lainciano · camada 01",
} as const;

// RASCUNHO: dono aprova. Falas curtas da casca (a ligar na B16/B17).
export const RASCUNHO = {
  janela: "A névoa do lago encosta no vidro. Lá longe, um poste de sódio.",
  portaNorte: "Trancada. Do outro lado, um corredor no escuro.",
  portaSul: "Fechou atrás de mim.",
  porao: "Trancada. Moscas, do outro lado.",
} as const;

// RASCUNHO: dono aprova. A folha na máquina de escrever (a frase da bíblia §7, com a maiúscula de começo de frase).
export const TYPEWRITER_PAGE: readonly string[] = ["Noite 1, 02:47. Cheguei."];

// RASCUNHO: dono aprova. Livro de visitas: nomes de placeholder e horas de chegada (os nomes de verdade, do ranking, entram
// na B16; a letra de cada linha muda de tinta para parecer gente diferente). Duas páginas de oito linhas.
export const GUESTBOOK_HEAD: { name: string; time: string } = { name: "Nome", time: "Chegada" };
export const GUESTBOOK_ROWS: readonly { name: string; time: string }[] = [
  { name: "M. Alves", time: "14:05" },
  { name: "Rita T.", time: "09:40" },
  { name: "J. Pereira", time: "22:15" },
  { name: "Dona Ilse", time: "16:30" },
  { name: "Caio", time: "03:12" },
  { name: "A. Nogueira", time: "11:50" },
  { name: "Bia", time: "19:08" },
  { name: "Seu Osmar", time: "07:25" },
  { name: "L. Campos", time: "23:47" },
  { name: "P. Ribeiro", time: "13:02" },
  { name: "Helena", time: "20:36" },
  { name: "Tomás", time: "05:55" },
  { name: "C. Duarte", time: "15:18" },
  { name: "Neusa", time: "10:21" },
  { name: "R. Matos", time: "18:44" },
  { name: "Dani", time: "01:09" },
];

// RASCUNHO: dono aprova. O que o dono gravou no mostrador do relógio (bíblia §7, 5) e o que está escrito na placa da parede
// sul (bíblia §7, 18; "lainciano · camada 01" é literal da bíblia). Letras de gravura: o desenho decide a caixa.
export const CLOCK_ENGRAVING = "memento mori";
export const PLAQUE_TEXT = "lainciano · camada 01";
