import { fitDistance } from "./orbit";
import type { V3 } from "./registry";

export type { V3 };

/**
 * Vistas fixas do visualizador (arte 3.4 e 5.3, só debug). Pura, sem three: a pose sai do tamanho da peça (m) e o
 * laboratório a aplica na órbita. A peça fica centrada na origem, então o alvo é sempre `[0,0,0]`.
 */
export type LabView = "frente" | "34" | "topo" | "silhueta" | "sala";
export const LAB_VIEWS: readonly LabView[] = ["frente", "34", "topo", "silhueta", "sala"];

export type ViewPose = {
  eye: V3;
  target: V3;
  /** Giro da órbita em torno de Y (rad); 0 = olho em +z. */
  yaw: number;
  /** Inclinação da CÂMERA (rad): negativa olha para baixo; o topo é -90°. */
  pitch: number;
  dist: number;
};

/** Regra 7 da arte 3.4: a silhueta é julgada a 3 m. */
export const SILHOUETTE_DIST = 3;
/** FOV vertical e proporção usados só para enquadrar as vistas do laboratório (fixos, para as fotos não mudarem). */
const FIT_FOV = 62;
const FIT_ASPECT = 16 / 9;

/** Elevação (rad, positiva = olho acima) por vista. */
const ELEVATION: Record<LabView, number> = { frente: 0.05, "34": 0.3, topo: Math.PI / 2, silhueta: 0.05, sala: 0.35 };
const YAW: Record<LabView, number> = { frente: 0, "34": 0.65, topo: 0, silhueta: 0, sala: 0.65 };

export function viewPose(size: V3, view: LabView): ViewPose {
  const radius = Math.max(Math.hypot(size[0], size[1], size[2]) / 2, 0.01);
  const fit = fitDistance(radius, FIT_FOV, FIT_ASPECT);
  const dist = view === "silhueta" ? SILHOUETTE_DIST : view === "sala" ? fit * 1.5 : fit;
  const yaw = YAW[view];
  const elevation = ELEVATION[view];
  const c = Math.cos(elevation);
  const eye: V3 = [dist * c * Math.sin(yaw), dist * Math.sin(elevation), dist * c * Math.cos(yaw)];
  return { eye, target: [0, 0, 0], yaw, pitch: -elevation, dist };
}
