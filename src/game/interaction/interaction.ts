import type * as THREE from "three";
import type { HoldSpec, InteractiveObject } from "../layers/types";
import type { Player } from "../player/controller";
import type { SaveV1 } from "../save/schema";
import { ITEM_NAMES, STRINGS } from "../shell/strings";
import { createGlow } from "./glow";
import { createHold, holdFor, type Hold } from "./hold";
import { aimPoint, announceTarget, cycleOrder, nextInCycle, objectVisible, promptFor, thingOf, type AnnounceKind, type PromptModel } from "./targeting";

/**
 * Interação do jogador com os objetos da camada (T9): junta a mira (que é do jogador, com histerese), o aviso, o
 * brilho, o segurar e o ciclo. Não conhece o DOM: fala com a casca por `InteractionUi`.
 *
 * - O aviso e o brilho existem SÓ com o objeto mirado e ao alcance (1,45 m no chão, 2,4 m em 3D).
 * - `E` com alvo age (ou começa o segurar, se o objeto é de segurar); `E` sem alvo ao alcance faz o ciclo, `Q`
 *   sempre faz: o olhar vira para o próximo objeto do lugar (habilitado, visível, não encoberto).
 * - Sentado (R9): sem outro objeto mirado, o aviso é "levantar" e `E` levanta (o próprio assento conta como "nenhum"); `Q`
 *   segue ciclando, só pelo que o olhar sentado alcança (o resto é pulado). No toque quem levanta é o botão da casca.
 * - Leitor de tela (R22): o alvo só é anunciado quando chega por Q/E (ciclo) ou pela lista de lugares (`arrived`);
 *   olhar por conta própria no meio do caminho cancela. Pegar um objeto também é anunciado.
 * - "Tocar duas vezes" (controles R24): o 1º E (ou toque) começa e o anel enche sozinho; o 2º cancela. O aviso mostra
 *   só a tecla (nada de "segure"). O segurar começado por toque não depende do centro da tela; olhar, andar ou tocar
 *   em outro lugar o cancela.
 * - Painel aberto: sem aviso, sem brilho, o segurar cai, `E` não faz nada aqui (o painel trata as próprias teclas).
 * - Toque (`coarse`): não há mira de passagem; tocar num objeto ao alcance age, num de segurar mostra a dica.
 *   Segurar por toque (T12, `touchHold`): o dedo parado no objeto de segurar faz o anel subir perto do dedo; quem
 *   decide se o dedo continua no alvo é o adaptador (`cancelHold`), não o centro da tela.
 */

export type InteractionUi = {
  /** Aviso (null esconde). Só muda quando o texto, a tecla ou o anel mudam (anel em 40 passos). */
  prompt(p: PromptModel | null): void;
  /** Mira: apagada (painel/toque), parada, ou sobre um alvo ao alcance. */
  reticle(s: "off" | "idle" | "hot"): void;
  /** Dica curta: nada ao alcance daqui, ou "segure E para <verbo>". */
  notice(n: { kind: "nothing" } | { kind: "hold"; verb: string }): void;
  /** Guardou algo no bolso: o aviso à vista, só o nome (controles §3.3). */
  picked(name: string): void;
  /** Região viva (R22): o ritmo é de quem recebe (`createAnnouncer`). */
  announce(kind: AnnounceKind, text: string): void;
};

export type InteractionOptions = {
  three: typeof THREE;
  camera: THREE.Camera;
  player: Pick<Player, "aimedId" | "aimTarget" | "place" | "lookAt" | "canFace" | "reduced" | "seated" | "setSeated">;
  objects: readonly InteractiveObject[];
  save: () => SaveV1;
  /** Aciona o objeto (a casca monta o `ActApi`). */
  act(o: InteractiveObject): void;
  ui: InteractionUi;
  /** O último ponteiro foi o dedo (muda com o jogo aberto, controles R26). */
  coarse?: boolean | (() => boolean);
  /** Nome da tecla de agir, pelo layout e pela predefinição (controles R27). */
  keyName?: () => string;
};

export type InteractionState = {
  aimedId: string | null;
  holdId: string | null;
  holdProgress: number;
  glow: string | null;
  /** Intensidade do brilho agora (0..1; fixo em 0,5 com movimento reduzido). */
  glowLevel: number;
  panel: boolean;
  lastCycled: string | null;
};

export type Interaction = {
  update(dt: number, t: number): void;
  /** E / clique apertado. */
  press(): void;
  /** E / clique solto. */
  release(): void;
  /** Q: vira para o próximo objeto do lugar. */
  cycle(): void;
  /** Chegou ao lugar escolhido na lista: o alvo à frente, se houver, é anunciado. */
  arrived(): void;
  /** A pessoa olhou, andou ou tocou por conta própria: o alvo que vier não é anunciado. */
  userLooked(): void;
  /** Vira o olhar para um ponto do objeto que o centro da tela acerta (ciclo, depuração). */
  face(o: InteractiveObject): void;
  /** Toque num objeto ao alcance. */
  activate(o: InteractiveObject): void;
  /**
   * Dedo pousado num objeto ao alcance (T12): se ele é de segurar agora, começa o segurar (anel em `at`, px no
   * palco) e devolve `true`; senão, nada (o toque segue como toque). Soltar é `release()`; o dedo sair, `cancelHold()`.
   */
  touchHold(o: InteractiveObject, at: { x: number; y: number }): boolean;
  /** O segurar em curso cai sem dica (o dedo saiu do alvo, o gesto foi cancelado). */
  cancelHold(): void;
  setPanel(open: boolean): void;
  state(): InteractionState;
  /** Quantos materiais o brilho acende no objeto (só depuração). */
  glowCount(id: string): number;
  dispose(): void;
};

const RING_STEPS = 40;
/** Quanto se espera o alvo do ciclo (giro de até 0,9 s e a histerese) e o da chegada (só a histerese) assentarem, em s. */
const EXPECT_CYCLE = { wait: 0, left: 3 } as const;
const EXPECT_ARRIVAL = { wait: 0.2, left: 1.5 } as const;

export function createInteraction(opts: InteractionOptions): Interaction {
  const { three, player, objects, ui } = opts;
  const isCoarse = () => (typeof opts.coarse === "function" ? opts.coarse() : opts.coarse === true);
  const toggles = () => opts.save().settings.holdMode === "toggle";
  const glow = createGlow(objects, () => player.reduced);
  const byId = (id: string | null) => (id === null ? undefined : objects.find((o) => o.id === id));

  let panel = false;
  let disposed = false;
  let hold: Hold | null = null;
  let holdObj: InteractiveObject | null = null;
  /** O segurar em curso fica como começou (o estado mudar no meio não troca a duração nem o verbo). */
  let holdSpec: HoldSpec | null = null;
  /** O segurar em curso é "tocar duas vezes"; `loose`: começou no toque, não depende do centro da tela. */
  let toggle = false;
  let loose = false;
  /** Largado por um `userLooked` neste gesto: o `activate` do mesmo clique não o recomeça. */
  let dropped: InteractiveObject | null = null;
  /** Segurar por toque: onde está o dedo (o alvo é o que está sob ele, não o centro da tela). */
  let holdAt: { x: number; y: number } | null = null;
  let lastCycled: string | null = null;
  /** Anúncio pendente: o alvo do ciclo (`id`) ou o que estiver à frente na chegada (`id` null). */
  let expected: { id: string | null; wait: number; left: number } | null = null;
  /** O objeto que sentou o jogador: mirado de novo, sentado, `E` levanta. */
  let seatId: string | null = null;
  let shown = "";
  let reticle = "";
  const point = new three.Vector3();
  const eye = new three.Vector3();
  const raycaster = new three.Raycaster();

  const emit = (p: PromptModel | null) => {
    // O anel anda em passos: poucas renderizações da casca e nenhum resíduo de ponto flutuante (0 é 0).
    const step = p && p.progress !== null ? Math.round(p.progress * RING_STEPS) : null;
    const key = p ? `${p.text}|${p.key}|${step ?? "-"}` : "";
    if (key === shown) return;
    shown = key;
    ui.prompt(p && step !== null ? { ...p, progress: step / RING_STEPS } : p);
  };
  const setReticle = (s: "off" | "idle" | "hot") => {
    if (s === reticle) return;
    reticle = s;
    ui.reticle(s);
  };
  const endHold = () => {
    hold?.cancel();
    hold = null;
    holdObj = null;
    holdSpec = null;
    holdAt = null;
    loose = false;
  };
  /** O 2º aperto de "tocar duas vezes": o anel recua e nada acontece. */
  const stopToggle = () => {
    if (!hold?.pressed || !toggle) return false;
    hold.press();
    return true;
  };

  /** O alvo de agora: o da histerese, ou (para não perder o primeiro aperto) a leitura crua se já está ao alcance. */
  const aimed = (): InteractiveObject | undefined => {
    const id = player.aimedId ?? (player.aimTarget?.inReach ? player.aimTarget.id : null);
    const o = byId(id);
    return o && o.enabled(opts.save()) ? o : undefined;
  };

  const run = (o: InteractiveObject) => {
    const was = player.seated;
    const verb = o.verb(opts.save());
    const items = opts.save().items;
    opts.act(o);
    // pegou: o verbo era "pegar" e o objeto saiu de cena, ou entrou um item novo no bolso
    const after = opts.save();
    const gone = verb.startsWith("pegar ") && (!o.enabled(after) || !objectVisible(o));
    const added = after.items.find((id) => !items.includes(id));
    if (gone || added) {
      const name = gone ? thingOf(verb) : (ITEM_NAMES[added!] ?? added!);
      ui.picked(name);
      ui.announce("event", `${STRINGS.stored}: ${name}`);
    }
    if (!was && player.seated) seatId = o.id;
  };
  /** Sentado e sem outro objeto em vista: o que `E` faz é levantar. */
  const canStand = (o: InteractiveObject | undefined) => player.seated && (!o || o.id === seatId);

  const startHold = (o: InteractiveObject) => {
    const spec = holdFor(o, opts.save());
    if (!spec) return;
    toggle = toggles();
    loose = false;
    hold = createHold(spec.seconds, toggle ? "toggle" : "hold");
    holdObj = o;
    holdSpec = spec;
    hold.press();
  };

  /** O ponto do objeto que o centro da tela acerta, daqui (fica em `point`). */
  const pointOf = (o: InteractiveObject) => {
    opts.camera.getWorldPosition(eye);
    return aimPoint(three, raycaster, eye, objects, o, opts.save(), point);
  };
  const face = (o: InteractiveObject) => {
    pointOf(o);
    player.lookAt(point.x, point.y, point.z);
  };

  const cycle = () => {
    if (disposed || panel) return;
    const order = cycleOrder(objects, player.place, opts.save(), objectVisible).filter((id) => {
      // sentado, o que fica além do limite do olhar é pulado: o giro pararia na borda, mirando parede (R9)
      pointOf(byId(id)!);
      return player.canFace(point.x, point.z);
    });
    const next = nextInCycle(order, lastCycled);
    const o = byId(next);
    if (!o) {
      ui.notice({ kind: "nothing" });
      return;
    }
    lastCycled = o.id;
    expected = { id: o.id, ...EXPECT_CYCLE };
    face(o);
  };

  /** O alvo esperado assentou: diz o nome e o que a tecla faz. */
  const announce = (dt: number) => {
    if (!expected) return;
    expected.wait -= dt;
    expected.left -= dt;
    const o = byId(player.aimedId);
    if (o && expected.wait <= 0 && (expected.id === null || expected.id === o.id)) {
      expected = null;
      const state = opts.save();
      const spec = holdFor(o, state);
      ui.announce("target", announceTarget(spec ? spec.verb : o.verb(state), spec && !toggles() ? "hold" : "press", isCoarse(), opts.keyName?.()));
    } else if (expected.left <= 0) expected = null;
  };

  /** O aviso de um segurar: em "tocar duas vezes" é a tecla sozinha, com o anel. */
  const asKey = (p: PromptModel | null): PromptModel | null => (p?.key === "hold" && toggles() ? { ...p, key: "press" } : p);

  const hint = (o: InteractiveObject) => {
    const spec = holdFor(o, opts.save());
    if (spec) ui.notice({ kind: "hold", verb: spec.verb });
  };

  return {
    update(dt, t) {
      if (disposed) return;
      dropped = null;
      if (panel) {
        expected = null;
        endHold();
        glow.set(null);
        emit(null);
        setReticle("off");
        return;
      }
      if (holdObj && hold) {
        // O segurar vale enquanto o mesmo objeto segue mirado; sair dele (ou o gesto acabar) fecha.
        if (hold.pressed && !holdAt && !loose && aimed()?.id !== holdObj.id) {
          endHold();
        } else {
          const r = hold.update(dt);
          if (r.done) {
            const o = holdObj;
            endHold();
            run(o);
          } else if (!hold.pressed && r.progress === 0) {
            endHold();
          }
        }
      }
      // O aviso e o brilho seguem o alvo da histerese (o mesmo que levanta a mão), não a leitura crua.
      const coarse = isCoarse();
      const aim = coarse ? undefined : byId(player.aimedId);
      const stand = !coarse && canStand(aim);
      const strict = stand ? undefined : aim;
      glow.set(strict ? strict.id : null);
      glow.update(t);
      // "mira maior" fica sempre à vista, também no toque (controles §5.3)
      setReticle(coarse && !opts.save().settings.bigReticle ? "off" : strict ? "hot" : "idle");
      announce(dt);
      if (holdObj && hold && holdSpec) {
        emit(asKey(holdAt ? { text: holdSpec.verb, key: "hold", progress: hold.progress, at: holdAt } : { text: holdSpec.verb, key: "hold", progress: hold.progress }));
      } else if (stand) {
        emit({ text: STRINGS.standUp, key: "press", progress: null });
      } else {
        emit(asKey(strict ? promptFor({ id: strict.id, inReach: true }, strict, opts.save(), 0, false) : null));
      }
    },
    press() {
      if (disposed || panel || stopToggle()) return;
      const o = aimed();
      if (canStand(o)) return player.setSeated(false);
      if (!o) return cycle();
      if (holdFor(o, opts.save())) startHold(o);
      else run(o);
    },
    release() {
      if (disposed || !hold || !holdObj) return;
      const spec = holdSpec;
      const r = hold.release();
      if (r.tooShort) {
        if (spec) ui.notice({ kind: "hold", verb: spec.verb });
        endHold();
      } else if (r.done) {
        endHold();
      }
    },
    cycle,
    arrived() {
      if (!disposed && !panel) expected = { id: null, ...EXPECT_ARRIVAL };
    },
    userLooked() {
      expected = null;
      // "tocar duas vezes" começado no toque: olhar, andar ou tocar em outro lugar larga
      dropped = toggle && (holdAt || loose) && stopToggle() ? holdObj : null;
    },
    face(o) {
      if (!disposed && !panel) face(o);
    },
    activate(o) {
      if (disposed || panel) return;
      if (!holdFor(o, opts.save())) return run(o);
      if (!toggles()) return hint(o);
      const again = dropped === o || (holdObj === o && stopToggle());
      dropped = null;
      if (again) return;
      startHold(o);
      loose = true;
    },
    touchHold(o, at) {
      if (disposed || panel || !o.enabled(opts.save()) || !holdFor(o, opts.save())) return false;
      if (holdObj === o && stopToggle()) return true;
      endHold();
      startHold(o);
      holdAt = { x: at.x, y: at.y };
      return true;
    },
    cancelHold() {
      endHold();
    },
    setPanel(open) {
      panel = open;
      if (open) {
        endHold();
        glow.set(null);
      }
    },
    state: () => ({
      aimedId: player.aimedId,
      holdId: holdObj?.id ?? null,
      holdProgress: hold?.progress ?? 0,
      glow: glow.current,
      glowLevel: glow.level,
      panel,
      lastCycled,
    }),
    glowCount: (id) => glow.materialCount(id),
    dispose() {
      if (disposed) return;
      disposed = true;
      endHold();
      glow.dispose();
    },
  };
}
