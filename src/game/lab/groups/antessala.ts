import type * as THREE from "three";
import { buildBasementDoor } from "../../layers/antessala/models/basementDoor";
import { buildCardReader } from "../../layers/antessala/models/cardReader";
import { buildClock } from "../../layers/antessala/models/clock";
import { buildCorkboard } from "../../layers/antessala/models/corkboard";
import { buildCounter, buildCounterDrawer } from "../../layers/antessala/models/counter";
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
import { buildSofa } from "../../layers/antessala/models/sofa";
import { buildTypewriter } from "../../layers/antessala/models/typewriter";
import { buildBasementOpening, buildFluorescentFixture, buildNorthDoor, buildSouthDoor, buildWindow, shellMaterials } from "../../layers/antessala/shell";
import type { Maker } from "../../render/kit";
import type { LabBuild, LabId } from "../registry";

/** Tira do modelo os planos de fundo (o lago, a névoa, o pátio, o corredor, o escuro): o laboratório mostra a peça. */
function without(root: THREE.Object3D, names: readonly string[]): THREE.Object3D {
  for (const name of names) root.getObjectByName(name)?.removeFromParent();
  return root;
}

const mats = (m: Maker) => shellMaterials(m);

/** Peças da casca da Antessala (B8), do jeito que a cena as monta, sem o lote (o laboratório as centraliza). */
export const builders: Partial<Record<LabId, LabBuild>> = {
  fluorescente: (m) => buildFluorescentFixture(m, mats(m)),
  "porta-norte": (m) => without(buildNorthDoor(m, mats(m)).root, ["corredor-alem"]),
  "porta-sul": (m) => without(buildSouthDoor(m, mats(m), "noite"), ["patio"]),
  janela: (m) => without(buildWindow(m, mats(m), "noite").root, ["nevoa", "lago"]),
  "porao-vao": (m) => without(buildBasementOpening(m, mats(m)), ["porao-escuro"]),
  balcao: (m) => buildCounter(m).root,
  "balcao-gaveta": (m) => buildCounterDrawer(m),
  cadeado: (m) => buildPadlock(m).root,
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
};
