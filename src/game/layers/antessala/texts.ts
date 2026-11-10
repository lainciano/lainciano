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

// RASCUNHO: dono aprova. Falas e rótulos dos objetos (B16). Frases da bíblia ficam em `BIBLIA`; o resto é rascunho curto.
export const OBJETOS = {
  verbs: {
    celular: "pegar o celular",
    carta: "ler a carta",
    livro: "ler o livro de visitas",
    maquina: "salvar na máquina de escrever",
    relogio: "examinar o relógio",
    gaveta: "abrir a gaveta",
    casaco: "revistar o casaco",
    chapeu: "olhar o chapéu",
    leitor: "usar o leitor de cartão",
    quadro: "olhar o quadro de cortiça",
    shape: "virar o shape",
    allstar: "olhar o tênis",
    radio: "pegar o rádio",
    muda: "regar a muda",
    regador: "pegar o regador",
    vitrine: "olhar a vitrine",
    caneca: "examinar a caneca",
    porao: "tentar a porta",
    portaNorte: "empurrar a porta",
    portaNorteAberta: "olhar o corredor",
    sofa: "sentar no sofá",
    placa: "ler a placa",
    janela: "olhar pela janela",
  },
  celularPego: "O celular ainda está quente da base.",
  salvo: "Salvo no Arquivo.",
  relogio: "Parado em 04:44. No mostrador, gravado: memento mori.",
  gaveta: "Trancada. Um cadeado de quatro dígitos.",
  casacoBolso: "No bolso, um cartão de reconhecimento.",
  casacoVazio: "O bolso está vazio.",
  leitorSemCartao: "Um leitor de cartão. O LED está vermelho.",
  shapeVerso: "No verso, a lápis, a planta de um prédio comprido.",
  radio: "Um rádio de bolso. Chia de leve.",
  mudaSemRegador: "O regador está ao lado.",
  mudaRegada: "A terra escurece, devagar.",
  mudaUmida: "A terra ainda está úmida.",
  regador: "Um regador de zinco, leve.",
  vitrine: "Atrás do vidro, a relíquia que ficou na entrada. Alguém a deixou exposta.",
  sofa: "O courino está frio. A manta de crochê, não.",
  placa: "lainciano · camada 01.",
  quadroTitulo: "quadro de cortiça",
  quadroVazio: "Barbante vermelho, tachinhas. Os recortes ainda não foram presos.",
  smsFrom: "rede",
  smsAt: "agora",
} as const;

// RASCUNHO: dono aprova. Carta de boas-vindas (bíblia §7, 2): o texto real da Home (disponibilidade e e-mail vêm do site) + o resto.
export const CARTA_ID = "carta";
export const DIARIO_ID = "diario";
export const LIVRO_ID = "livro-visitas";
export const QUADRO_ID = "quadro";

export function cartaText(site: { email: string; availability: string } | undefined): string {
  const lines = ["Se você chegou até aqui, entre.", "", "Eu sou o lainciano. Faço software."];
  if (site) lines.push("", site.availability, `Escreva para ${site.email}.`);
  lines.push("", "Fique à vontade. A casa é velha, mas a luz aguenta.");
  return lines.join("\n");
}

/** Linhas do livro de visitas a partir do ranking real: nome e o dia (dd/mm; o ranking só guarda o dia). */
export function guestRowsFrom(entries: readonly { nickname: string; createdAt: number }[] | null): { name: string; time: string }[] {
  if (!entries) return [];
  return entries.slice(0, 16).map((e) => {
    const d = new Date(e.createdAt);
    const dd = String(d.getUTCDate()).padStart(2, "0");
    const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
    return { name: e.nickname, time: `${dd}/${mm}` };
  });
}

export function guestbookText(rows: readonly { name: string; time: string }[]): string {
  if (rows.length === 0) return `Nome · Chegada\n\n(a página está em branco)\n\n${BOOK_FOOTER}`;
  return ["Nome · Chegada", "", ...rows.map((r) => `${r.name} · ${r.time}`), "", BOOK_FOOTER].join("\n");
}

export function projectsText(projects: readonly { title: string; year: number; kind?: string }[]): string {
  return projects.map((p) => `${p.title} · ${p.year}${p.kind ? ` · ${p.kind}` : ""}`).join("\n");
}

/** A linha do Arquivo escrita na máquina: a hora local de quem salvou (decisão 6 do dono). */
export const diarioLine = (hhmm: string) => `Noite 1, ${hhmm}. Cheguei.`;

// RASCUNHO: dono aprova. Falas do puzzle principal (B17). O saldo do leitor é da bíblia (`BIBLIA.leitor`).
export const MAIN_LINES = {
  casacoBolso: OBJETOS.casacoBolso,
  casacoVazio: OBJETOS.casacoVazio,
  leitorSemCartao: "Sem cartão. O LED continua vermelho.",
  leitorAberto: "A porta já cedeu. O corredor está escuro.",
  portaTrancada: RASCUNHO.portaNorte,
  portaCorredor: "O corredor das alas, no escuro. Cheira a desinfetante velho.",
  vibra: "O celular vibra no balcão.",
} as const;

/** Cartão final da camada (B17): o tempo em minutos, nunca em ms. RASCUNHO. */
export const FIM_ID = "fim-camada-01";
export function fimText(minutes: number): string {
  return ["Camada 01 · Antessala", "", `Tempo: ${minutes} ${minutes === 1 ? "minuto" : "minutos"}`, "", BIBLIA.leitor].join("\n");
}

// RASCUNHO: dono aprova. Puzzle opcional do relógio (B18). As pistas saem pelo rádio de bolso (da vaga à direta).
export const CLOCK_HINTS = [
  "O que parou às quatro?",
  "O relógio da parede marca quatro e quarenta e quatro. O livro de visitas fala dessa hora.",
  "O cadeado tem quatro rodas: zero, quatro, quatro, quatro. Ou force, se tiver pressa.",
] as const;
export const RADIO_LABEL = "rádio";

export const CLOCK_LINES = {
  naoCede: "Não cede.",
  cedeu: "O cadeado cede. A gaveta desliza.",
  chave: "Uma chave de corda, de latão.",
  semChave: "Os dois furos do mostrador estão vazios. Falta a chave de corda.",
  tique: "A corda aperta. Pela primeira vez, o relógio faz tique.",
  reliquia: "Atrás da portinhola, um sigilo: memento mori.",
  forcou: "O cadeado estala e se parte. A gaveta cede, torta.",
  gavetaVazia: "A gaveta está vazia.",
  gavetaAberta: "A gaveta está aberta.",
  portinhola: "A portinhola do pêndulo está aberta.",
  relicVazia: "O compartimento está vazio.",
} as const;

export const NOTE_TITLE = "bilhete";
// RASCUNHO: dono aprova. O bilhete à mão na gaveta.
export const NOTE_TEXT = ["Dá corda uma vez.", "Só uma. Ele gosta de ser lembrado.", "", "· l."].join("\n");
export const BOOK_FOOTER = "A hora em que tudo parou.";

export const RELIC_TEXT = { clean: "Um medalhão de bronze. No sigilo: memento mori.", cracked: "Um medalhão de bronze, trincado de ponta a ponta. No sigilo: memento mori." } as const;

export const CLOCK_VERBS = {
  cadeado: "girar o cadeado",
  forcar: "forçar o cadeado",
  chave: "pegar a chave de corda",
  bilhete: "ler o bilhete",
  corda: "dar corda",
  reliquia: "pegar a relíquia",
} as const;
