import type * as THREE from "three";
import type { HdKit } from "../../../render/hdKit";
import type { Maker } from "../../../render/kit";
import { mulberry, type Draw } from "../../../render/paint";
import { PORCH_ASHTRAY, PORCH_BOWL, PORCH_CHAIR, VARANDA } from "../../antessala/annex";
import { SOUTH_DOOR } from "../../antessala/places";

/**
 * A varanda da frente (T3, ficha de gesto: ele fumava olhando o vale). Cadeira de palha virada para o vale, gasta do
 * lado do braço em que ele se apoiava; cinzeiro de pé com uma bituca; a tigela do cachorro vazia com o nome pintado à
 * mão; o capacho com pelo preto; pegadas de barro que só entram (de cachorro, da alameda até a porta).
 */

/** Tigela de ágata com "VIGIA" pintado à mão na borda. */
const drawBowlName: Draw = (g, w, h) => {
  g.fillStyle = "#d9d2c0";
  g.fillRect(0, 0, w, h);
  g.fillStyle = "#7a1c18";
  g.font = `bold ${h * 0.55}px "Segoe Script", "Comic Sans MS", cursive`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText("VIGIA", w * 0.25, h * 0.55);
};

/** Pegadas de barro de cachorro, da alameda (sul) até a porta (norte), em alfa. */
const drawPawPrints: Draw = (g, w, h) => {
  const r = mulberry(4451);
  g.clearRect(0, 0, w, h);
  for (let i = 0; i < 14; i++) {
    const t = i / 13;
    const side = i % 2 ? 1 : -1;
    const x = w * (0.52 + side * 0.04 + (r() - 0.5) * 0.02 + (1 - t) * 0.06);
    const y = h * (1 - t);
    const a = 0.55 * (1 - t * 0.6);
    g.fillStyle = `rgba(52,34,20,${a})`;
    g.beginPath();
    g.ellipse(x, y, w * 0.018, h * 0.022, 0, 0, Math.PI * 2);
    g.fill();
    for (let k = 0; k < 4; k++) {
      g.beginPath();
      g.ellipse(x + (k - 1.5) * w * 0.012, y - h * 0.028, w * 0.007, h * 0.009, 0, 0, Math.PI * 2);
      g.fill();
    }
  }
};

/** Palha trançada: xadrez de fitas claras e escuras, com o lado gasto mais escuro e brilhante. */
const drawStraw: Draw = (g, w, h) => {
  const r = mulberry(4452);
  for (let y = 0; y < h; y += h / 32)
    for (let x = 0; x < w; x += w / 32) {
      const over = (Math.floor(x / (w / 32)) + Math.floor(y / (h / 32))) % 2;
      const tone = (over ? 196 : 160) + Math.floor(r() * 20);
      g.fillStyle = `rgb(${tone},${tone - 30},${tone - 90})`;
      g.fillRect(x, y, w / 32 - 1, h / 32 - 1);
    }
  const wear = g.createLinearGradient(0, 0, w, 0);
  wear.addColorStop(0, "rgba(60,40,20,0.45)");
  wear.addColorStop(0.35, "rgba(60,40,20,0)");
  g.fillStyle = wear;
  g.fillRect(0, 0, w, h);
};

export type PorchParts = { root: THREE.Group; chair: THREE.Group; ashtray: THREE.Group; bowl: THREE.Group; butt: THREE.Mesh };

export function buildPorch(m: Maker, kit: HdKit): PorchParts {
  const { T } = m;
  const S = (key: string, color: number, roughness: number, metalness = 0) => kit.surface(`hotel:varanda:${key}`, { color, roughness, metalness });
  const root = new T.Group();
  root.name = "varanda-pecas";
  const frame = S("cadeira-madeira", 0x4a2e18, 0.55);
  const straw = kit.surface("hotel:varanda:palha", { roughness: 0.85 });
  straw.map = kit.paint("hotel:varanda:palha", drawStraw, 512, "color");

  // --- cadeira de palha (assento e encosto de palha, braços de madeira), virada para o vale
  const chair = new T.Group();
  chair.name = "cadeira";
  const W = PORCH_CHAIR.x1 - PORCH_CHAIR.x0;
  const D = PORCH_CHAIR.z1 - PORCH_CHAIR.z0;
  for (const [x, z, hh] of [[-1, -1, 0.95], [1, -1, 0.95], [-1, 1, 0.62], [1, 1, 0.62]] as const) m.box(0.035, hh, 0.035, frame, chair, x * (W / 2 - 0.03), hh / 2, z * (D / 2 - 0.03), { chamfer: 0.005 });
  m.box(W - 0.04, 0.04, D - 0.04, straw, chair, 0, 0.43, 0, { chamfer: 0.006 });
  const back = m.box(W - 0.06, 0.5, 0.02, straw, chair, 0, 0.72, -D / 2 + 0.03, { chamfer: 0.004 });
  back.rotation.x = -0.12;
  for (const x of [-1, 1]) m.box(0.05, 0.03, D - 0.02, frame, chair, x * (W / 2 - 0.03), 0.64, 0, { chamfer: 0.006 });
  chair.position.set((PORCH_CHAIR.x0 + PORCH_CHAIR.x1) / 2, 0, (PORCH_CHAIR.z0 + PORCH_CHAIR.z1) / 2);
  // virada para o vale (sul), um pouco torta: arrastada para ver melhor
  chair.rotation.y = Math.PI + 0.18;
  root.add(chair);

  // --- cinzeiro de pé com uma bituca
  const ashtray = new T.Group();
  ashtray.name = "cinzeiro";
  const metal = S("cinzeiro", 0x3a3634, 0.4, 0.8);
  m.mesh(new T.CylinderGeometry(0.11, 0.13, 0.025, 24), metal, ashtray, 0, 0.0125, 0, {});
  m.mesh(new T.CylinderGeometry(0.012, 0.012, 0.62, 10), metal, ashtray, 0, 0.33, 0, {});
  m.mesh(new T.CylinderGeometry(0.09, 0.06, 0.03, 24, 1, true), metal, ashtray, 0, 0.65, 0, {});
  m.mesh(new T.CircleGeometry(0.06, 20).rotateX(-Math.PI / 2), S("cinza", 0x5a5652, 0.95), ashtray, 0, 0.638, 0, {});
  const butt = m.mesh(new T.CylinderGeometry(0.0038, 0.0038, 0.03, 8).rotateZ(Math.PI / 2), S("bituca", 0xc79a5a, 0.8), ashtray, 0.02, 0.643, 0.01, {});
  butt.rotation.y = 0.8;
  butt.name = "bituca";
  ashtray.position.set(PORCH_ASHTRAY.x, 0, PORCH_ASHTRAY.z);
  root.add(ashtray);

  // --- tigela de ágata vazia com o nome pintado
  const bowl = new T.Group();
  bowl.name = "tigela";
  const nameMat = kit.surface("hotel:varanda:tigela", { roughness: 0.3 });
  nameMat.map = kit.paint("hotel:varanda:tigela", drawBowlName, 256, "color");
  const bowlProfile = [
    [0.001, 0],
    [0.07, 0.002],
    [0.1, 0.05],
    [0.105, 0.06],
    [0.098, 0.062],
    [0.07, 0.01],
    [0.001, 0.008],
  ].map(([x, y]) => new T.Vector2(x, y));
  m.mesh(new T.LatheGeometry(bowlProfile, 32), nameMat, bowl, 0, 0, 0, {});
  bowl.position.set(PORCH_BOWL.x, 0.001, PORCH_BOWL.z);
  bowl.rotation.y = 2.4;
  root.add(bowl);

  // --- capacho com pelo diante da porta
  const mat = S("capacho", 0x4a3a26, 0.95);
  m.box(0.8, 0.018, 0.5, mat, root, (SOUTH_DOOR.x0 + SOUTH_DOOR.x1) / 2, 0.009, VARANDA.minZ + 0.35, { chamfer: 0.004 });
  const fur = S("pelo-no-capacho", 0x0c0b0b, 0.9);
  const rnd = mulberry(4453);
  for (let i = 0; i < 9; i++) m.box(0.04 + rnd() * 0.05, 0.002, 0.01, fur, root, (rnd() - 0.5) * 0.6, 0.019, VARANDA.minZ + 0.2 + rnd() * 0.3, { cast: false }).rotation.y = rnd() * 3;

  // --- pegadas de barro que só entram (decalque no assoalho)
  const prints = kit.surface("hotel:varanda:pegadas", { color: 0xffffff, roughness: 0.9, transparent: true, baked: false });
  prints.map = kit.paint("hotel:varanda:pegadas", drawPawPrints, 512, "color");
  prints.depthWrite = false;
  const decal = m.mesh(new T.PlaneGeometry(0.9, VARANDA.maxZ - VARANDA.minZ - 0.5).rotateX(-Math.PI / 2), prints, root, 0.1, 0.003, (VARANDA.minZ + VARANDA.maxZ) / 2 + 0.2, { cast: false });
  decal.name = "pegadas";
  decal.renderOrder = 1;
  decal.userData.dynamic = true;

  return { root, chair, ashtray, bowl, butt };
}
