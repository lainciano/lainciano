/**
 * Textos da ala dos quartos (Episódio 2). RASCUNHO: o dono reescreve (manual `docs/superpowers/manual-trocas.md`).
 * Falas e legendas com maiúscula no início; rótulos de UI (verbos) em minúsculas.
 */

export const ALA_VERBOS = {
  olhar: "olhar",
  ler: "ler",
  voltar: "voltar à portaria",
  abrir: "abrir",
  abrir12: "abrir o 12",
  janela: "abrir a janela",
  destravar: "destravar a janela",
  bilhete: "ler o bilhete",
  relogio: "olhar o relógio",
} as const;

export const ALA_FALAS = {
  trancada: "[a maçaneta gira em falso]",
  corrente: "[a corrente segura a porta. Pela fresta: o quarto vazio, a janela fechada]",
  trinco: "[o trinco está passado por dentro]",
  zumbido: "[zumbido baixo, constante]",
  destravou: "[o trinco cede. A janela fica entreaberta]",
} as const;

/** Os fatos dos quartos (spec §5.1 c): o mesmo maço, com um cigarro a menos de quarto para quarto. RASCUNHO. */
export const FATOS = {
  maco9: "[o mesmo maço do casaco dela. Faltam três]",
  maco10: "[o mesmo maço. Faltam quatro]",
  maco11: "[o mesmo maço. Faltam cinco]",
  fotoRosto: "[uma foto 3×4: o rosto que ela desenhou no livro]",
  fotoCostas: "[uma foto 3×4: alguém de costas, de casaco]",
  arandela: "[a arandela perto do 12 para de piscar]",
} as const;

/** A folha pela metade na máquina de escrever da sala de leitura (Q4: trecho de post do blog; até lá, texto do jogo). */
export const FOLHA_MAQUINA = ["noite 4", "", "Cheguei de novo e o casaco já estava no cabideiro.", "Escrevo para ver se a letra continua a mesma.", "Continua."].join("\n");

/** O quarto 12 e o apagão (spec §3.7–§4). RASCUNHO. */
export const DOZE = {
  bilhete: "Não deixe o relógio voltar.",
  relogio: "[o relógio de cabeceira: 04:43]",
  clique: "[clique. 04:44]",
  fimTitulo: "Pernoite: Hóspedes · fim do episódio 2",
  fimLinha: "noite 2 · 04:44",
  continuar: "continuar",
  emBreve: "[em breve]",
  site: "voltar ao site (menu, sair do jogo)",
} as const;
