import type * as THREE from "three";
import type { Maker } from "../../../render/kit";
import { protoColor } from "../../../render/materials";
import { chamferBox } from "../../../render/shapes";
import { atlasCell, createAssembly, type Cell } from "./assemble";
import { drawReaderAtlas, READER_ATLAS, READER_CELL, READER_LED_LOCAL, READER_PLATE, READER_SLOT } from "./cardReader.textures";
import { READER } from "./walls";

/**
 * Leitor de cartão da porta norte (B11), em código: uma caixa de plástico grafite com o chanfro gasto, a placa da frente
 * (anel do LED, pictograma do cartão, seta e a fenda de preto fundo, tudo na textura), dois lábios que erguem a borda da
 * fenda, quatro parafusos, e o cabo de borracha que sai da lateral e corre rente à parede até o batente da porta. O LED é
 * uma cúpula SOLTA com material próprio: `setLed` troca vermelho / verde / apagado sem redesenhar textura nenhuma (a B19 liga
 * quando o cartão é aceito). Instalado por ele: o sujo de dedo da parede em volta já está na textura da parede.
 *
 * Duas chamadas de desenho: o corpo (atlas de 4 células, estático) e o LED (solto). Nasce com o LED vermelho (acesso negado).
 *
 * Quadro local: origem no CENTRO da caixa, o fundo em z = 0, +z para a sala, +x à direita, +y para cima.
 */

export type LedState = "apagado" | "vermelho" | "verde";

/** Cores do LED por estado (lidas como lineares, como todas do jogo). `#c0230f` é a cor de pista do jogo; o LED é um tom mais vivo. */
export const LED = {
  apagado: { emissive: 0x000000, color: 0x1a0c08 },
  vermelho: { emissive: 0xe0290f, color: 0x3a0e08 },
  verde: { emissive: 0x2fe05a, color: 0x0c3a1a },
} as const;

export type CardReaderParts = {
  root: THREE.Group;
  body: THREE.Mesh;
  /** A cúpula do LED (solta). */
  led: THREE.Mesh;
  /** Troca o estado do LED (o material que está de fato na malha). */
  setLed(state: LedState): void;
  ledState(): LedState;
};

export function buildCardReader(m: Maker, initial: LedState = "vermelho"): CardReaderParts {
  const { T, kit } = m;
  const root = new T.Group();
  root.name = "leitor";
  const cell = (i: number): Cell => atlasCell(READER_ATLAS.cols, READER_ATLAS.rows, i, 0.006);
  const A = createAssembly(T);
  const { w, h, d } = READER;
  const pw = READER_PLATE.w / 1000;
  const ph = READER_PLATE.h / 1000;
  const plateT = 0.003;
  const box = (bw: number, bh: number, bd: number, c: number, x: number, y: number, z: number, chamfer: number) =>
    A.add(chamferBox(T, bw, bh, bd, { chamfer, seg: 1, uv: { mode: "face" } }), cell(c), { x, y, z });
  box(w, h, d, READER_CELL.plastic, 0, 0, d / 2, 0.003);
  box(pw, ph, plateT, READER_CELL.front, 0, 0, d + plateT / 2, 0.0012);
  // lábios que erguem a borda da fenda (a fenda é pintada na placa)
  const slotLen = (READER_SLOT.y1 - READER_SLOT.y0) / 1000;
  const slotY = (ph / 2) - ((READER_SLOT.y0 + READER_SLOT.y1) / 2) / 1000;
  for (const s of [-1, 1]) box(0.0035, slotLen, 0.0035, READER_CELL.plastic, s * (READER_SLOT.w / 2000 + 0.00175), slotY, d + plateT + 0.00175, 0);
  // parafusos de cabeça baixa nos cantos da placa
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      const cone = new T.ConeGeometry(0.0033, 0.0026, 6, 1, true);
      cone.rotateX(Math.PI / 2);
      A.add(cone, cell(READER_CELL.metal), { x: sx * (pw / 2 - 0.0042), y: sy * (ph / 2 - 0.0058), z: d + plateT + 0.0013 });
    }
  }
  // cabo de borracha: sai da lateral esquerda e corre rente à parede até o batente da porta (a 12,5 cm)
  const curve = new T.CatmullRomCurve3(
    [new T.Vector3(-w / 2 + 0.002, 0.034, 0.008), new T.Vector3(-w / 2 - 0.016, 0.034, 0.0035), new T.Vector3(-0.09, 0.03, 0.0026), new T.Vector3(-0.124, 0.02, 0.0022)],
    false,
    "centripetal",
  );
  A.add(new T.TubeGeometry(curve, 6, 0.0016, 4, false), cell(READER_CELL.black));
  const mat = kit.phong({ map: m.tex("leitor", drawReaderAtlas, 128), shininess: 30, specular: 0x24241e });
  const body = m.mesh(m.own(A.build()), mat, root, 0, 0, 0, { name: "leitor-corpo", cast: false });

  // LED: cúpula solta com material próprio (emissivo trocável)
  const dome = new T.SphereGeometry(0.0048, 8, 2, 0, Math.PI * 2, 0, Math.PI / 2);
  dome.rotateX(Math.PI / 2);
  const ledMat = kit.phong({ color: LED[initial].color, emissive: LED[initial].emissive, shininess: 90, specular: 0x886655 });
  const led = m.mesh(m.own(dome), ledMat, root, READER_LED_LOCAL.x, READER_LED_LOCAL.y, d + plateT, { name: "leitor-led", cast: false });
  led.userData.dynamic = true;
  let state: LedState = initial;
  const setLed = (next: LedState) => {
    const mm = led.material as THREE.MeshPhongMaterial;
    mm.color.copy(protoColor(T, LED[next].color));
    mm.emissive.copy(protoColor(T, LED[next].emissive));
    state = next;
  };
  return { root, body, led, setLed, ledState: () => state };
}
