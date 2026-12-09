import type * as THREE from "three";
import type { GameAudio } from "../audio/types";
import type { HdKit } from "../render/hdKit";
import type { LightFile } from "../render/light/format";
import type { RoomLight } from "../render/light/spec";
import type { LightUniforms } from "../render/surface";
import type { MaterialKit } from "../render/materials";
import type { LayerId, SaveV1 } from "../save/schema";
import type { FogSpec } from "../render/fog";
import type { Level } from "../runtime/level";
import type { WetFloorSpec } from "../render/wetFloor";
import type { SaveApi } from "../save/store";
import type { Box2 } from "../world/collision";
import type { PlaceGraph } from "../world/places";
import type { SurfaceMaterial, SurfaceZone } from "../world/surfaces";

/** `LayerId` vive no schema do save (uma só definição); reexportado aqui para quem fala de camadas. */
export type { LayerId };

/** O que uma camada devolve ao sair: só o que mudou, no formato que `SaveApi.patch` aceita. */
export type SavePatch = Partial<SaveV1>;

/** Fala/legenda. A T10 reexporta este tipo de `shell/subtitles.ts`. */
export type Line = {
  text: string;
  label?: string;
  kind?: "speech" | "sound" | "system";
  /**
   * Pista da escada (T12): fala como as outras (faixa, serifa), mas com prioridade menor que a da história (nunca a
   * corta; espera na fila curta, ver `shell/lineQueue.ts`) e maior que a dos avisos de sistema.
   */
  hint?: boolean;
  /** Aviso de sistema que responde a um gesto do jogador (T12): corta a pista na tela (ela volta para a fila). */
  gesture?: boolean;
};

/**
 * Documento lido em dois níveis (T10, bíblia 12b): o nível 1 é a imagem do papel pintada em código (letra à mão,
 * pontilhado) e o nível 2 é o texto limpo (`text`), que também é o que o leitor de tela recebe.
 */
export type Doc = {
  id: string;
  title: string;
  /** Texto limpo. Linhas separadas por `\n`; uma linha vazia é um respiro entre parágrafos. */
  text: string;
  /** Aspecto do papel (nível 1). Tudo opcional: o padrão é uma folha de caderno dobrada. */
  look?: DocLook;
  /** A linha do livro de hóspedes (T5f): o leitor mostra o campo do nome e o quadrado do retrato; `sign` volta à camada. */
  form?: { kind: "guestbook"; name: string | null; face?: string | null; sign(name: string, face: string | null): void };
  /** Botões do documento (Episódio 2, E3: "continuar" no cartão do fim leva à noite seguinte). Fecham o leitor e agem. */
  actions?: { label: string; run(): void }[];
};

export type DocLook = {
  /** Cor do papel (CSS). */
  tone?: string;
  /** Cor da tinta (CSS). */
  ink?: string;
  /** Semente das manchas e do tremor da letra: o mesmo papel a cada abertura. */
  seed?: number;
  /** Dobras horizontais (0 = papel liso). */
  folds?: number;
  /** Pauta de caderno e margem vermelha. */
  ruled?: boolean;
  /** Assinatura à mão no fim, se houver. */
  signature?: string;
};

export type AssetRef = { key: string; url: string; bytes: number };

export type Manifest = {
  id: LayerId;
  textures: AssetRef[];
  models: AssetRef[];
  audio: AssetRef[];
  budget: { triangles: number; textureBytes: number };
};

/**
 * O que o motor entrega à camada. `kit` e `audio` são compartilhados e só morrem com o engine: a camada
 * descarta apenas o que ela mesma criou.
 */
export type GameCtx = {
  /** V0.3.6b (aditivo): movimento reduzido em vigor (ajuste do jogo ou sistema), ao vivo. Ausente = o sistema. */
  reducedMotion?(): boolean;
  three: typeof THREE;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  kit: MaterialKit;
  audio: GameAudio;
  say(text: Line): void;
  save: SaveApi;
  /**
   * Pós-processamento da cena (B16): fade (na cadeia de quadro). Modo e falha de vídeo não fazem nada desde o T4 (o PSX
   * saiu; voltam como ruptura). `reset()` devolve tudo ao padrão e o carregador o chama quando a camada sai.
   */
  post: PostApi;
  /** Dados do site que o console já recebe (projetos, e-mail, disponibilidade): a carta e o quadro leem daqui. Ausente em testes. */
  site?: SiteInfo;
  /**
   * Leitura da memória do site (B19, só leitura): quantas visitas ao site (sem horas: nada narra a pessoa). A
   * estranheza do livro usa. Em modo leitura a memória não muda (a contagem fica onde estava). Ausente em testes.
   */
  memory?(): { visits: number };
  /**
   * Alta fidelidade: o kit, os pesos da luz assada e o carregador do `.light.bin`. Opcional no tipo (testes com
   * contexto falso); a camada que não sabe usar simplesmente ignora.
   */
  hd?: {
    kit: HdKit;
    light: LightUniforms;
    loadLight(url: string, signal: AbortSignal): Promise<LightFile | null>;
    /** Volumes de névoa da sala (M1): a camada liga no `enter` e solta (`null`) no `dispose`. */
    fog?(spec: FogSpec | null): void;
    /** Captura o ambiente da sala para reflexo (M1) a partir de `at`; `null` solta. */
    env?(at: readonly [number, number, number] | null): void;
    /** Piso molhado da sala (prova B): a camada liga no `enter` e solta (`null`) no `dispose`; o nível decide o tamanho. */
    wetFloor?(spec: WetFloorSpec | null): void;
    /** O escuro (apagão, lâmpada caída): o olho abre 1,9× e se acostuma devagar (prova B2). */
    dark?(on: boolean): void;
    /** O nível do quadro agora (F1: a vida da sala desenha menos no médio e quase nada no baixo). */
    level?(): Level;
  };
  /** Leva o jogador a um lugar na hora, sem andar (cortes de cena: o ônibus do prólogo, a chegada). Ausente em testes. */
  travel?(place: string): void;
  /** Leva o jogador ANDANDO a um lugar pelo grafo (descer do ônibus); resolve `false` se mexer-se cancelou. */
  walk?(place: string): Promise<boolean>;
  /** Abre um documento no leitor fora de um gesto (o cartão do fim do episódio). Ausente em testes. */
  read?(doc: Doc): void;
  /**
   * Troca de camada no meio da sessão (Episódio 2, E1: a porta norte leva à ala; a porta do saguão traz de volta).
   * Escurece, grava a camada e o lugar de chegada no save e reabre o mundo do save. Ausente em testes.
   */
  switchLayer?(layer: LayerId, place: string): void;
  /** O apagão visto pelo save (`save/nights.ts` `nextNight`): a noite seguinte começa na varanda. Ausente em testes. */
  newNight?(): void;
};

export type SiteInfo = { projects: { slug: string; title: string; year: number; kind?: string }[]; email: string; availability: string };

export type PostApi = {
  mode(m: 0 | 1 | 2): void;
  /** `s` é a força (0..1); dura `seconds`. */
  glitch(s: number, seconds: number): void;
  /** Leva o fade ao valor `v` (0 escuro, 1 normal) em `seconds`. */
  fade(v: number, seconds: number): void;
  reset(): void;
};

/**
 * O que um objeto pode fazer ao ser acionado. O spec não fixa este tipo; é o mínimo que os objetos da 1A
 * precisam (mexer no save, falar, tocar um som, abrir o exame). A T9 liga as implementações.
 */
export type ActApi = {
  save: SaveApi;
  say(text: Line): void;
  sfx(name: string): void;
  examine(o: { root: THREE.Object3D; distance: number; title: string; text: string }): void;
  /** Abre o documento no leitor de dois níveis (T10). `clean` abre direto a versão em texto (o R da leitura em close). */
  read(doc: Doc, opts?: { clean?: boolean }): void;
  /** Marca o documento como lido (som de papel e a flag do menu de pausa) sem abrir o leitor: a leitura em close (06/12). */
  noteRead?(doc: Doc): void;
  /**
   * Senta (a câmera desce e a trilha baixa) ou levanta. Andar levanta sozinho. `look` (V0.2.3): ao sentar, o olhar vira para o
   * ponto na duração da R4 (cancelável; corte com movimento reduzido).
   */
  sit?(on: boolean, look?: { x: number; y: number; z: number }, front?: { x: number; z: number }): void;
  /** Abre um painel de foco (B18): a câmera vai a uma pose e as setas/arrasto mexem nas peças (o cadeado de rodas). */
  focus?(panel: FocusPanel): void;
  /** Abre o menu do jogo (T5f: sentar ao computador da portaria é o menu, D6). */
  menu?(): void;
};

/** Uma peça do painel de foco. As vizinhas (`left`…`down`, ids) montam o grafo de navegação (`interaction/focusNav.ts`). */
export type FocusPiece = {
  id: string;
  /** O que o raio do toque/clique acerta (caixa de acerto invisível ou a própria peça). */
  root: THREE.Object3D;
  label: string;
  /** Tocar (sem arrastar) nesta peça age em vez de só focar. */
  tap?: boolean;
  left?: string;
  right?: string;
  up?: string;
  down?: string;
};

/** O que o painel de foco entrega à camada quando age. */
export type FocusApi = Pick<ActApi, "save" | "say" | "sfx"> & { close(): void };

/**
 * Painel de foco (B18): a câmera vai à `pose`, as mãos se guardam, setas/WASD navegam entre `pieces` e E age. Nenhum DOM
 * novo sobre o canvas. `nav` pode tratar o gesto na peça (as rodas giram com cima/baixo): devolve `true` se tratou, e
 * então o foco não anda. `fill` são as peças que ganham uma luz local (emissivo) enquanto o painel está aberto.
 */
export type FocusPanel = {
  id: string;
  /** `exposure`: multiplicador da exposição no close (prova B2 `FOCUS`: página clara pede menos, canto escuro mais). */
  pose: { position: [number, number, number]; target: [number, number, number]; exposure?: number };
  pieces: FocusPiece[];
  start: string;
  fill?: THREE.Object3D[];
  act(pieceId: string, api: FocusApi): void;
  nav?(pieceId: string, dx: -1 | 0 | 1, dy: -1 | 0 | 1, api: FocusApi): boolean;
  /** Texto dito quando o foco muda ou a peça muda (leitor de tela e legenda). */
  announce?(pieceId: string, state: SaveV1): string;
  /**
   * Leitura em close (06/12): o mouse (ou o arrasto) passeia o olhar pela página até `pan` metros para cada lado e a roda
   * aproxima até a fração `zoom` da distância. Sem isto o painel é de peças (o cadeado).
   */
  read?: { pan: number; zoom: number };
  /** R no close: a versão em texto do papel. */
  text?(api: FocusApi): void;
};

/** O segurar de um objeto: quanto tempo e o verbo do aviso ("forçar a porta"). */
export type HoldSpec = { seconds: number; verb: string };

export type InteractiveObject = {
  id: string;
  place: string;
  roots: THREE.Object3D[];
  material: SurfaceMaterial;
  verb(state: SaveV1): string;
  enabled(state: SaveV1): boolean;
  /**
   * Objeto de segurar. Função do estado do save (T12: E na porta usa a chave; "forçar" só depois da 3ª pista):
   * devolver `undefined` quer dizer "agora não é de segurar", e o toque rápido age. O literal `{ seconds, verb }`
   * continua valendo (sempre de segurar). Leia sempre por `holdFor(objeto, save)` (interaction/hold.ts).
   */
  hold?: HoldSpec | ((state: SaveV1) => HoldSpec | undefined);
  /**
   * Objeto que o encobre (emenda 1A/T9): enquanto o objeto com este id estiver habilitado e visível, este não entra
   * no ciclo de alvos (a carta sob o celular). A mira por raio já não o alcança: o outro o tapa.
   */
  hiddenBy?: string;
  act(api: ActApi): void;
};

/**
 * Puzzle da camada visto pela sessão (T12, emenda aditiva): o que a escada de pistas precisa. O redutor e o estado
 * são da camada (`puzzles/types.ts`, `save.puzzles[id]`); a sessão só corre o relógio e fala as pistas.
 */
export type LayerPuzzle = {
  hints: readonly string[];
  /** Pistas já dadas, segundo o save (recarregar não repete). */
  given(state: SaveV1): number;
  /** Passos dados no puzzle: quando muda, o relógio da escada zera. */
  steps(state: SaveV1): number;
  solved(state: SaveV1): boolean;
  /** B7 (aditivo, opcional): a saída foi forçada em vez de resolvida (a memória do site anota que o visitante forçou). */
  forced?(state: SaveV1): boolean;
  /** A escada soltou mais uma pista: a camada grava (e a 3ª libera a saída). */
  hint(): void;
  /** Id gravado na memória do site (pistas e saída forçada); sem ele vale o id da camada. */
  id?: string;
  /** A escada só corre quando isto é verdadeiro (ex.: depois de ver o relógio). Ausente = sempre. */
  ready?(state: SaveV1): boolean;
  /** Segundos entre pistas (o opcional é mais lento que o principal). Ausente = o da sessão. */
  gap?: number;
  /** Rótulo da voz que fala as pistas (o rádio). */
  voice?: string;
};

/** Provas das estranhezas (B19, só debug): o que já aconteceu e o estado do gato, do tubo, do café e do livro. */
export type OdditiesDebug = {
  fired: string[];
  time: number;
  cat: { visible: boolean; x: number; y: number; z: number; mode: string; t: number; total: number };
  tube: number;
  coffee: "frio" | "morno";
  steam: boolean;
  bookLine: string | null;
};
/** `force` dispara uma estranheza; `catAt` prende o gato numa fração do percurso (0..1; `null` solta). */
export type OddityDebugCommand = { force?: string; catAt?: number | null };

/** SMS do celular (B16): o `read` vem do save (`flags["sms:<id>"]`), não daqui. */
export type PhoneMessageInfo = { id: string; from: string; at: string; text: string };

/** Item que o celular mostra (T11): nome e descrição curta. */
export type ItemInfo = { name: string; desc: string };

/** Mecânicas que só existem onde a sala usa (controles R25): agachar (C), espiar (Z/X) e lanterna (F). */
export type Moves = { crouch?: boolean; peek?: boolean; flash?: boolean };

export type LayerInstance = {
  places: PlaceGraph;
  /** O que a camada liga (V0.3.6a, aditivo). Ausente = tudo desligado: a tecla não faz nada. */
  moves?: Moves;
  /**
   * Catálogo do celular (T11, emenda aditiva): os documentos que o Arquivo pode reabrir (o save guarda só o id lido,
   * `flags["lido:<id>"]`) e o nome/descrição dos itens. Opcional: sem ele, o Arquivo e os itens mostram o id.
   */
  catalog?: { docs?: Doc[]; items?: Record<string, ItemInfo>; messages?: (state: SaveV1) => PhoneMessageInfo[] };
  colliders: Box2[];
  surfaces: SurfaceZone[];
  /** Gate do celular (B17): `false` e o Tab não abre (a Antessala só o libera depois de pegá-lo). Ausente = sempre pronto. */
  phoneReady?(state: SaveV1): boolean;
  /** Puzzle da camada para a escada de pistas (T12). Opcional: camada sem puzzle não tem pistas. */
  puzzle?: LayerPuzzle;
  /** Puzzle opcional (B18): escada própria, sem prender a camada; a memória o anota por `id`. */
  optional?: LayerPuzzle;
  /** Provas de aparência (só debug): os dígitos que o cadeado mostra de frente, lidos da cena. */
  debug?: { lockDigits(): number[] | null; oddities?(): OdditiesDebug; oddity?(cmd: OddityDebugCommand): void; game?(): unknown; gameAct?(a: unknown): void };
  objects: InteractiveObject[];
  /**
   * Alta fidelidade (T0): a luz da sala e as malhas estáticas (com `name` único e estável) que recebem luz assada; o
   * assador (`?assar=`) lê daqui. `occluders` = o que só faz sombra.
   */
  light?: { spec: RoomLight; meshes(): THREE.Mesh[]; occluders?(): THREE.Mesh[] };
  /** Aplica o estado salvo (portas abertas, itens pegos). */
  enter(save: SaveV1): void;
  update(dt: number, t: number): void;
  /** Devolve o que mudou nesta camada. */
  exit(): SavePatch;
  /** Descarta TUDO o que a camada criou (geometria, material, textura, render target extra, listener). */
  dispose(): void;
};

/**
 * Coletor de posse da carga (emenda aditiva ao contrato §3, Ruling 7). `own(recurso)` registra qualquer coisa
 * com `dispose()` e a devolve; `own.add(fn)` registra uma limpeza qualquer (listener, objectURL…).
 * O carregador drena em ordem reversa, cada item protegido: quando a carga falha ou é abortada (inclusive
 * `load` que ignora o sinal e só termina depois), e, no caminho feliz, depois do `instance.dispose()`.
 * Depois de drenado, um `own()` tardio (callback de TextureLoader, por exemplo) descarta na hora.
 */
export type Own = {
  <T extends { dispose(): void }>(resource: T): T;
  add(cleanup: () => void): void;
};

/**
 * Regras do `load` (emenda ao §3, Ruling 7):
 * - NUNCA toca `ctx.scene`: constrói um `Group` raiz privado; `instance.enter()` o anexa à cena e
 *   `instance.dispose()` o solta e descarta o que criou. Assim uma carga cancelada não deixa rastro na cena.
 * - Tudo o que cria (geometria, material, textura, render target, listener) passa por `own(...)`, para o
 *   carregador limpar se o `load` rejeitar ou for abortado; o que `kit` e `audio` entregam é compartilhado e
 *   NÃO entra em `own`.
 * - Pode parar cedo se `signal` abortar; se ignorar o sinal, o carregador descarta o resultado quando chegar.
 */
export type Layer = {
  id: LayerId;
  manifest: Manifest;
  load(ctx: GameCtx, signal: AbortSignal, own: Own): Promise<LayerInstance>;
};
