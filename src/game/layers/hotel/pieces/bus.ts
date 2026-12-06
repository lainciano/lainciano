import type * as THREE from "three";
import type { HdKit } from "../../../render/hdKit";
import type { Maker } from "../../../render/kit";
import { mulberry, type Draw } from "../../../render/paint";
import type { Box2 } from "../../../world/collision";
import type { Place } from "../../../world/places";

/**
 * O último ônibus da serra (prólogo "horas antes"): um ônibus de linha de 2005, quase vazio, à noite, com chuva no
 * vidro. Fica longe da casa (x = 40) e é uma ilha no grafo de lugares (nada liga a portaria a ele). Luz em tempo real
 * (a fluorescente do corredor): nada aqui entra no assado (`lit` falso na casca, materiais `baked: false`).
 * Peças que o jogo usa: a carta e o mapa no banco ao lado, a cordinha ao longo do teto, a janela que corre.
 */

export const BUS_AT = { x: 40, z: 0 } as const;
const W = 2.4;
const L = 9;
const H = 2.25;

const P = (id: string, x: number, z: number, fx: number, fz: number, pitch: number, name: string): Place => ({
  id,
  x: BUS_AT.x + x,
  z: BUS_AT.z + z,
  face: { x: fx, z: fz },
  pitch,
  name,
  hidden: true,
});

/** O banco (de frente para o motorista, o norte) e a porta da frente. */
export const BUS_PLACES: Record<string, Place> = {
  "onibus-banco": P("onibus-banco", -0.3, 1.5, 0.25, -0.97, -0.25, "o banco"),
  "onibus-porta": P("onibus-porta", 0.55, -3.3, 0.4, -0.92, -0.05, "a porta do ônibus"),
};
export const BUS_EDGES: Record<string, string[]> = { "onibus-banco": ["onibus-porta"], "onibus-porta": ["onibus-banco"] };

const T_WALL = 0.2;
/** Paredes (as laterais com as janelas) e as fileiras de bancos dos dois lados do corredor. */
export const BUS_COLLIDERS: Box2[] = [
  { minX: BUS_AT.x - W / 2 - T_WALL, maxX: BUS_AT.x - W / 2, minZ: BUS_AT.z - L / 2, maxZ: BUS_AT.z + L / 2 },
  { minX: BUS_AT.x + W / 2, maxX: BUS_AT.x + W / 2 + T_WALL, minZ: BUS_AT.z - L / 2, maxZ: BUS_AT.z + L / 2 },
  { minX: BUS_AT.x - W / 2, maxX: BUS_AT.x + W / 2, minZ: BUS_AT.z - L / 2 - T_WALL, maxZ: BUS_AT.z - L / 2 },
  { minX: BUS_AT.x - W / 2, maxX: BUS_AT.x + W / 2, minZ: BUS_AT.z + L / 2, maxZ: BUS_AT.z + L / 2 + T_WALL },
];

/** A estrada à noite pela janela: escuro com faixas de luz de poste e reflexos; corre em x com o tempo. */
const drawRoad: Draw = (g, w, h) => {
  const r = mulberry(2005);
  g.fillStyle = "#03050a";
  g.fillRect(0, 0, w, h);
  // morro e mata contra um céu quase preto
  g.fillStyle = "#010203";
  g.beginPath();
  g.moveTo(0, h * 0.55);
  for (let x = 0; x <= w; x += w / 24) g.lineTo(x, h * (0.4 + r() * 0.18));
  g.lineTo(w, h);
  g.lineTo(0, h);
  g.fill();
  // um poste ou outro (luz âmbar borrada pela chuva)
  for (let i = 0; i < 3; i++) {
    const x = w * (0.15 + i * 0.33 + r() * 0.05);
    const grad = g.createRadialGradient(x, h * 0.3, 0, x, h * 0.3, w * 0.08);
    grad.addColorStop(0, "rgba(255,190,110,0.55)");
    grad.addColorStop(1, "rgba(255,190,110,0)");
    g.fillStyle = grad;
    g.fillRect(x - w * 0.1, 0, w * 0.2, h * 0.7);
  }
};

/** A chuva no vidro: gotas e trilhas escorrendo (em alfa, por cima da estrada). */
const drawRain: Draw = (g, w, h) => {
  const r = mulberry(612);
  g.clearRect(0, 0, w, h);
  for (let i = 0; i < 220; i++) {
    const x = r() * w;
    const y = r() * h;
    const len = 4 + r() * 30;
    g.strokeStyle = `rgba(190,210,230,${0.12 + r() * 0.25})`;
    g.lineWidth = 1 + r() * 1.5;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + r() * 3 - 1.5, y + len);
    g.stroke();
  }
};

export type BusParts = { root: THREE.Group; letter: THREE.Mesh; map: THREE.Mesh; cord: THREE.Mesh; cordHit: THREE.Mesh; road: THREE.Texture; light: THREE.PointLight };

export function buildBus(m: Maker, kit: HdKit): BusParts {
  const { T } = m;
  const root = new T.Group();
  root.name = "onibus";
  root.position.set(BUS_AT.x, 0, BUS_AT.z);
  const S = (key: string, color: number, roughness: number, metalness = 0) => kit.surface(`onibus:${key}`, { color, roughness, metalness, baked: false });
  const unlit = (o: THREE.Object3D) => o.traverse((n) => (n.userData.lit = false));

  // casca: piso de borracha, laterais de chapa pintada, teto de fórmica; a frente e o fundo fechados
  const floor = S("piso", 0x1c1c1e, 0.9);
  const wall = S("chapa", 0x5d6b66, 0.6, 0.2);
  const ceil = S("teto", 0x9c9a90, 0.7);
  m.box(W, 0.04, L, floor, root, 0, -0.02, 0, {});
  m.box(W, 0.04, L, ceil, root, 0, H, 0, {});
  for (const side of [-1, 1]) {
    // faixa de baixo (até a janela) e de cima (acima dela); a janela fica no meio
    m.box(0.06, 0.85, L, wall, root, side * (W / 2 + 0.03), 0.425, 0, {});
    m.box(0.06, 0.35, L, wall, root, side * (W / 2 + 0.03), H - 0.175, 0, {});
  }
  m.box(W, H, 0.06, wall, root, 0, H / 2, -L / 2 - 0.03, {});
  m.box(W, H, 0.06, wall, root, 0, H / 2, L / 2 + 0.03, {});

  // janelas dos dois lados: a estrada correndo e a chuva por cima
  const road = kit.paint("onibus:estrada", drawRoad, 512, "color");
  road.wrapS = T.RepeatWrapping;
  road.repeat.set(2, 1);
  const glass = kit.surface("onibus:janela", { color: 0x000000, emissive: 0xffffff, emissiveIntensity: 0.55, roughness: 0.1, baked: false });
  glass.emissiveMap = road;
  const rain = kit.surface("onibus:chuva", { color: 0xffffff, map: kit.paint("onibus:chuva", drawRain, 512, "color"), transparent: true, opacity: 0.6, roughness: 0.2, baked: false });
  rain.depthWrite = false;
  const winH = H - 0.85 - 0.35;
  for (const side of [-1, 1]) {
    const pane = m.mesh(new T.PlaneGeometry(L, winH), glass, root, side * (W / 2 - 0.005), 0.85 + winH / 2, 0, { cast: false });
    pane.rotation.y = -side * (Math.PI / 2);
    const drops = m.mesh(new T.PlaneGeometry(L, winH), rain, root, side * (W / 2 - 0.02), 0.85 + winH / 2, 0, { cast: false });
    drops.rotation.y = -side * (Math.PI / 2);
  }

  // bancos: encosto e assento de napa, em fileiras dos dois lados do corredor
  const seat = S("napa", 0x3a2a22, 0.55);
  const frame = S("tubo", 0x8a8d90, 0.35, 0.8);
  for (let row = 0; row < 7; row++) {
    const z = -L / 2 + 1.6 + row * 1.0;
    for (const side of [-1, 1]) {
      const x = side * (W / 2 - 0.5);
      m.box(0.85, 0.1, 0.45, seat, root, x, 0.45, z, { chamfer: 0.02 });
      m.box(0.85, 0.55, 0.08, seat, root, x, 0.72, z + 0.22, { chamfer: 0.02 });
      m.box(0.03, 0.42, 0.03, frame, root, x, 0.21, z, {});
    }
  }
  // a cordinha ao longo do teto, do lado direito, com o sino na frente
  const cordMat = S("cordinha", 0xb09a6a, 0.8);
  const cord = m.mesh(new T.CylinderGeometry(0.008, 0.008, L - 0.4, 6).rotateX(Math.PI / 2), cordMat, root, W / 2 - 0.25, H - 0.12, 0, { cast: false });
  cord.name = "cordinha";
  // o trecho da cordinha sobre o banco: caixa de acerto invisível (a cordinha inteira mira o meio do ônibus, longe)
  const cordHit = new T.Mesh(m.own(new T.BoxGeometry(0.3, 0.2, 0.7)), m.own(new T.MeshBasicMaterial({ visible: false })));
  cordHit.position.set(W / 2 - 0.3, H - 0.25, 1.4);
  cordHit.name = "alvo:cordinha";
  root.add(cordHit);

  // no banco ao lado: a carta (envelope do hotel) e o mapa dobrado
  const paper = S("papel", 0xd9cdb0, 0.85);
  const letter = m.mesh(new T.BoxGeometry(0.22, 0.004, 0.11), paper, root, -0.65, 0.505, 1.4, { cast: false });
  letter.rotation.y = 0.3;
  letter.name = "carta";
  const mapMat = S("mapa", 0xc8bc98, 0.85);
  const map = m.mesh(new T.BoxGeometry(0.16, 0.006, 0.2), mapMat, root, -0.45, 0.507, 1.62, { cast: false });
  map.rotation.y = -0.4;
  map.name = "mapa";

  // a fluorescente do corredor (a única luz; meia potência, fria)
  const light = new T.PointLight(0xcfe3ff, 1.6, 7, 2);
  light.position.set(0, H - 0.2, 0.5);
  root.add(light);
  unlit(root);
  return { root, letter, map, cord, cordHit, road, light };
}
