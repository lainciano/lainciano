import type * as THREE from "three";
import type { FocusApi, FocusPanel, FocusPiece } from "../types";
import { PADLOCK_AT } from "./models/counter";
import { WHEELS, type PadlockParts } from "./models/padlock";
import { readClock, type ClockAction } from "./puzzleClock";

/**
 * Painel de foco do cadeado da gaveta (B18, 1º uso de `interaction/focusPanel.ts`): a câmera chega perto da frente do
 * cadeado; esquerda/direita escolhem a roda, cima/baixo a giram (cima = o dígito sobe), E (ou tocar na argola) puxa. Arrastar
 * uma roda no eixo vertical também a gira. Com a gaveta aberta o painel fecha sozinho.
 */

/** A câmera a 24 cm da frente do cadeado (a frente dele olha para +x), na altura das rodas. */
const DISTANCE = 0.24;

export const wheelPiece = (i: number) => `roda-${i}`;
const wheelOf = (id: string) => (id.startsWith("roda-") ? Number(id.slice(5)) : -1);

export function createLockPanel(o: { padlock: PadlockParts; pieces: readonly THREE.Object3D[]; shackle: THREE.Object3D; dispatch(api: FocusApi, a: ClockAction): void }): FocusPanel {
  const pieces: FocusPiece[] = [
    ...Array.from({ length: WHEELS }, (_, i): FocusPiece => ({
      id: wheelPiece(i),
      root: o.pieces[i],
      label: `roda ${i + 1} de ${WHEELS}`,
      left: i > 0 ? wheelPiece(i - 1) : undefined,
      right: i < WHEELS - 1 ? wheelPiece(i + 1) : undefined,
      down: "argola",
    })),
    { id: "argola", root: o.shackle, label: "argola: puxar para abrir", tap: true, up: wheelPiece(1), left: wheelPiece(0), right: wheelPiece(WHEELS - 1) },
  ];
  const y = PADLOCK_AT.y + 0.02;
  return {
    id: "cadeado",
    pose: { position: [PADLOCK_AT.x + DISTANCE, y + 0.01, PADLOCK_AT.z], target: [PADLOCK_AT.x, y, PADLOCK_AT.z] },
    pieces,
    start: wheelPiece(0),
    fill: [o.padlock.root],
    act(_id, api) {
      o.dispatch(api, { type: "open-drawer" });
      if (readClock(api.save.get()).drawerOpen) api.close();
    },
    nav(id, _dx, dy, api) {
      const wheel = wheelOf(id);
      if (wheel < 0 || dy === 0) return false;
      o.dispatch(api, { type: "turn", wheel, dir: dy });
      return true;
    },
    announce(id, s) {
      const wheel = wheelOf(id);
      return wheel < 0 ? pieces[pieces.length - 1].label : `roda ${wheel + 1} de ${WHEELS}, dígito ${readClock(s).wheels[wheel]}`;
    },
  };
}
