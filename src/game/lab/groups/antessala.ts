import type * as THREE from "three";
import { buildBasementDoor } from "../../layers/antessala/models/basementDoor";
import { buildCardReader } from "../../layers/antessala/models/cardReader";
import { buildCoatRack } from "../../layers/antessala/models/coatRack";
import { buildClock } from "../../layers/antessala/models/clock";
import { buildCorkboard } from "../../layers/antessala/models/corkboard";
import { buildCounter, buildCounterDrawer } from "../../layers/antessala/models/counter";
import { buildRelic } from "../../layers/antessala/models/relic";
import { buildDrawerContents } from "../../layers/antessala/models/winding";
import { buildPadlock } from "../../layers/antessala/models/padlock";
import { buildGuestbook } from "../../layers/antessala/models/guestbook";
import { buildLetter } from "../../layers/antessala/models/letter";
import { buildMug } from "../../layers/antessala/models/mug";
import { buildPhoneDock } from "../../layers/antessala/models/phoneDock";
import { buildPlaque } from "../../layers/antessala/models/plaque";
import { buildHeater } from "../../layers/antessala/models/heater";
import { buildLivingRug } from "../../layers/antessala/models/living";
import { buildRadio } from "../../layers/antessala/models/radio";
import { buildSideTable } from "../../layers/antessala/models/sideTable";
import { buildSkateboard } from "../../layers/antessala/models/skateboard";
import { buildSneakers } from "../../layers/antessala/models/sneakers";
import { buildSeedling, buildWateringCan, type SeedlingStage } from "../../layers/antessala/models/seedling";
import { buildAntessalaVitrine } from "../../layers/antessala/models/vitrine";
import { buildSofa } from "../../layers/antessala/models/sofa";
import { buildTypewriter } from "../../layers/antessala/models/typewriter";
import { buildBasementOpening, buildFluorescentFixture, buildNorthDoor, buildSouthDoor, buildWindow, shellMaterials } from "../../layers/antessala/shell";
import type { Maker } from "../../render/kit";
import type { HdKit } from "../../render/hdKit";
import { createDog } from "../../layers/antessala/pieces/vigia";
import type { LabBuild, LabId } from "../registry";

/** Tira do modelo os planos de fundo (o lago, a névoa, o pátio, o corredor, o escuro): o laboratório mostra a peça. */
function without(root: THREE.Object3D, names: readonly string[]): THREE.Object3D {
  for (const name of names) root.getObjectByName(name)?.removeFromParent();
  return root;
}

const mats = (m: Maker) => shellMaterials(m);

/** A muda num estágio e o regador ao lado (como no parapeito: o bico aponta para o vaso). */
function seedlingLab(m: Maker, s: SeedlingStage): THREE.Object3D {
  const seedling = buildSeedling(m, s);
  const can = buildWateringCan(m);
  can.root.position.set(0, 0, -0.24);
  seedling.root.add(can.root);
  return seedling.root;
}

/** Peças da casca da Antessala (B8), do jeito que a cena as monta, sem o lote (o laboratório as centraliza). */
/** O Vigia em pé, parado (degrau A), com a chave na coleira. */
function vigiaLab(m: Maker): THREE.Object3D {
  const dog = createDog(m.T, m.kit as HdKit, m.own, "A");
  dog.update({ pose: "em-pe", speed: 0, turn: 0, lookAt: null, wag: 0, ears: 0, bark: false, breathing: 0 }, 1 / 60, 0);
  // para fotografar as animações em sequência (scripts de foto do laboratório): `window.__vigiaLab.update(...)`
  const w = globalThis as { __vigiaLab?: unknown };
  w.__vigiaLab = dog;
  dog.root.userData.labDispose = () => {
    if (w.__vigiaLab === dog) delete w.__vigiaLab;
    dog.dispose();
  };
  return dog.root;
}

export const builders: Partial<Record<LabId, LabBuild>> = {
  vigia: vigiaLab,
  fluorescente: (m) => buildFluorescentFixture(m, mats(m)),
  "porta-norte": (m) => without(buildNorthDoor(m, mats(m)).root, ["corredor-alem"]),
  "porta-sul": (m) => without(buildSouthDoor(m, mats(m), "noite"), ["patio"]),
  janela: (m) => without(buildWindow(m, mats(m), "noite").root, ["nevoa", "lago"]),
  "porao-vao": (m) => without(buildBasementOpening(m, mats(m)), ["porao-escuro"]),
  balcao: (m) => buildCounter(m).root,
  "gaveta": (m) => buildCounterDrawer(m),
  cadeado: (m) => buildPadlock(m).root,
  reliquia: (m) => buildRelic(m).root,
  "gaveta-conteudo": (m) => {
    const holder = new m.T.Group();
    const { key, note } = buildDrawerContents(m, holder);
    key.position.set(-0.05, 0, 0);
    key.rotation.y = 0;
    note.position.set(0.05, 0, 0);
    note.rotation.y = 0;
    return holder;
  },
  maquina: (m) => buildTypewriter(m).root,
  livro: (m) => buildGuestbook(m).root,
  caneca: (m) => buildMug(m).root,
  carta: (m) => buildLetter(m).root,
  "base-celular": (m) => buildPhoneDock(m, { cable: "stub" }).root,
  relogio: (m) => buildClock(m).root,
  quadro: (m) => buildCorkboard(m).root,
  placa: (m) => buildPlaque(m).root,
  leitor: (m) => buildCardReader(m).root,
  "porta-porao": (m) => {
    // sem a pose da sala (virada para o oeste): o laboratório a mostra de frente
    const door = buildBasementDoor(m, mats(m));
    door.root.position.set(0, 0, 0);
    door.root.rotation.y = 0;
    return door.root;
  },
  // o canto do estar (B12)
  sofa: (m) => buildSofa(m).root,
  mesinha: (m) => buildSideTable(m).root,
  radio: (m) => buildRadio(m).root,
  aquecedor: (m) => buildHeater(m).root,
  shape: (m) => buildSkateboard(m).root,
  "all-star": (m) => buildSneakers(m).root,
  "tapete-estar": (m) => buildLivingRug(m).root,
  // o lado sul/leste e o parapeito (B13)
  cabideiro: (m) => buildCoatRack(m).root,
  vitrine: (m) => buildAntessalaVitrine(m).root,
  "muda-estagio-0": (m) => seedlingLab(m, 0),
  "muda-estagio-1": (m) => seedlingLab(m, 1),
  "muda-estagio-2": (m) => seedlingLab(m, 2),
  muda: (m) => seedlingLab(m, 3),
};
