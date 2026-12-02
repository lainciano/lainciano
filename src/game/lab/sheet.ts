import type { Lab } from "./lab";
import { labMeta, LAB_IDS, type LabGroup, type LabId, type V3 } from "./registry";
import type { LabView } from "./views";

/**
 * Folha de contato (V0.1.3, só debug; `?debug=1&lab=1&sheet=<grupo>`): uma grade de células, uma por modelo do grupo, cada
 * uma com a vista de frente e a de 3/4 e uma linha de números (triângulos, chamadas, medidas em cm). O resultado fica
 * num `<canvas data-lab-sheet>` e em `window.__criptaSheet` (dados) para o e2e gravar o PNG e o JSON.
 */
export const SHEET_VIEWS: readonly LabView[] = ["frente", "34"];
const THUMB = 220;
const PAD = 8;
const TEXT_H = 54;
export const CELL_W = SHEET_VIEWS.length * THUMB + PAD * 3;
export const CELL_H = THUMB + TEXT_H + PAD * 2;

export type SheetCell = { id: string; label: string; views: LabView[]; tris: number; calls: number; sizeCm: V3 };
export type SheetData = { group: string; ids: string[]; cells: SheetCell[]; width: number; height: number; done: boolean };

export function sheetLayout(count: number, cols: number): { cols: number; rows: number; width: number; height: number; at(i: number): { x: number; y: number } } {
  const c = Math.max(1, Math.min(cols, count || 1));
  const rows = Math.max(1, Math.ceil(count / c));
  return { cols: c, rows, width: c * CELL_W, height: rows * CELL_H, at: (i) => ({ x: (i % c) * CELL_W, y: Math.floor(i / c) * CELL_H }) };
}

declare global {
  interface Window {
    __criptaSheet?: SheetData;
  }
}

const cm = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 1 });

export async function buildSheet(lab: Lab, group: LabGroup, signal: AbortSignal): Promise<HTMLCanvasElement | null> {
  const ids = LAB_IDS.filter((id) => labMeta(id).group === group);
  const layout = sheetLayout(ids.length, 4);
  const canvas = document.createElement("canvas");
  canvas.width = layout.width;
  canvas.height = layout.height;
  canvas.dataset.labSheet = group;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#0a0605";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.font = "13px monospace";
  const data: SheetData = { group, ids: [...ids], cells: [], width: layout.width, height: layout.height, done: false };
  window.__criptaSheet = data;

  for (let i = 0; i < ids.length; i++) {
    if (signal.aborted) return null;
    const id: LabId = ids[i];
    await lab.select(id);
    const { x, y } = layout.at(i);
    const views: LabView[] = [];
    let last = { tris: 0, calls: 0, sizeCm: [0, 0, 0] as V3 };
    for (let v = 0; v < SHEET_VIEWS.length; v++) {
      await lab.setView(SHEET_VIEWS[v]);
      const s = await lab.shot();
      last = { tris: s.tris, calls: s.calls, sizeCm: s.sizeCm };
      await lab.drawTo(ctx, x + PAD + v * (THUMB + PAD), y + PAD, THUMB, THUMB);
      views.push(SHEET_VIEWS[v]);
    }
    const ty = y + PAD + THUMB + 16;
    ctx.fillStyle = "#ece4d6";
    ctx.fillText(id, x + PAD, ty);
    ctx.fillStyle = "#9a9288";
    ctx.fillText(`${last.tris} tris · ${last.calls} calls`, x + PAD, ty + 16);
    ctx.fillText(`${last.sizeCm.map(cm).join(" × ")} cm`, x + PAD, ty + 32);
    ctx.strokeStyle = "#3a332c";
    ctx.strokeRect(x + 0.5, y + 0.5, CELL_W - 1, CELL_H - 1);
    data.cells.push({ id, label: labMeta(id).label, views, ...last });
  }
  data.done = true;
  return canvas;
}
