import type * as THREE from "three";
import type { HdKit } from "../../render/hdKit";
import type { Maker } from "../../render/kit";
import { buildChair, buildFridge, buildGasBottle, buildSinkCounter, buildStove, buildTable, buildWallCabinet } from "../../layers/hotel/pieces/copa.furniture";
import { createCopaTools, type CopaTools } from "../../layers/hotel/pieces/copa.kit";
import {
  buildClayFilter,
  buildClothFilter,
  buildCoffeePot,
  buildCoffeeTin,
  buildDishRack,
  buildDishTowel,
  buildEnamelMug,
  buildKettle,
  buildLighter,
  buildSparkLighter,
  buildThermos,
} from "../../layers/hotel/pieces/copa.things";
import type { LabBuild, LabId } from "../registry";

/** As peças da copa do hotel (F3, 06/12), cada uma sozinha na origem, como a copa as monta (antes de girar). */
const tools = (m: Maker): CopaTools => createCopaTools(m, m.kit as HdKit);
const wrap = (o: THREE.Object3D, m: Maker): THREE.Object3D => {
  const g = new m.T.Group();
  g.add(o);
  return g;
};

export const builders: Partial<Record<LabId, LabBuild>> = {
  "copa-balcao-pia": (m) => buildSinkCounter(tools(m), 1.8, 0.57, 0.88, 0.18).root,
  "copa-armario-aereo": (m) => buildWallCabinet(tools(m), 1.1, 0.65, 0.33).root,
  "copa-fogao": (m) => buildStove(tools(m), 0.86).root,
  "copa-botijao": (m) =>
    buildGasBottle(tools(m), [
      [0, 0.5, 0],
      [0.05, 0.38, 0.1],
      [0.2, 0.1, 0.15],
      [0.5, 0.07, 0.15],
    ]).root,
  "copa-geladeira": (m) => buildFridge(tools(m), 0.6, 1.5, 0.64).root,
  "copa-mesa": (m) => buildTable(tools(m), 0.76, 0.58, 0.76),
  "copa-cadeira": (m) => buildChair(tools(m), true),
  "copa-filtro": (m) => buildClayFilter(tools(m), 0).root,
  "copa-chaleira": (m) => buildKettle(tools(m)).root,
  "copa-bule": (m) => {
    const t = tools(m);
    const pot = buildCoffeePot(t);
    const filter = buildClothFilter(t);
    filter.position.y = 0.168;
    filter.rotation.y = Math.PI;
    pot.root.add(filter);
    return pot.root;
  },
  "copa-lata-cafe": (m) => buildCoffeeTin(tools(m)).root,
  "copa-caneca": (m) => buildEnamelMug(tools(m), "caneca"),
  "copa-escorredor": (m) => buildDishRack(tools(m)),
  "copa-isqueiro": (m) => buildLighter(tools(m)),
  "copa-acendedor": (m) => buildSparkLighter(tools(m)).root,
  "copa-garrafa": (m) => buildThermos(tools(m)),
  "copa-pano": (m) => wrap(buildDishTowel(tools(m), 0.18, 0.007), m),
};
