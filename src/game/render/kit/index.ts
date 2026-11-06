export { createMaker, type BoxOpts, type Maker, type MeshOpts } from "./maker";
export { boxFaces, knob, type FaceMaterials } from "./parts";
export {
  buildCeiling,
  buildFloor,
  buildSkirting,
  buildWalls,
  roomBounds,
  roomLattice,
  wallSegments,
  type Lattice,
  type Opening,
  type RoomSpec,
  type WallId,
  type WallSkin,
} from "./room";
export { buildLamp, drawEnamelIn, drawEnamelOut, type LampParts } from "./lamp";
export { kitGlass, type GlassOptions } from "./glass";
export { buildVitrine, VITRINE_T, type VitrineOptions, type VitrineParts } from "./vitrine";
export { buildRug, type RugBox, type RugOptions, type RugParts } from "./rug";
export { RUG_BRASA, RUG_MAR, RUG_VARIANTS, RUG_VINHO, type RugVariant, type RugVariantId } from "./rugTextures";
