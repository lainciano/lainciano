/**
 * Painel de números do `?debug=1&hud=1` (V0.1.3): o dono mede no celular, que não tem console. Formatação pura (sem DOM,
 * sem three) para o texto da tela e o texto do botão "copiar" saírem iguais e testáveis. Rótulos literais: é ferramenta
 * de desenvolvimento, não texto do jogo.
 */
export type HudInput = {
  /** Tempo de quadro em ms (o mesmo de `__cripta.fps`). */
  fps: { p50: number; p95: number };
  frame: { calls: number; triangles: number };
  /** Nível da cadeia de quadro e a escala do alvo (0–1). */
  quality: { level: string; scale: number };
  place: string | null;
  layer?: string;
};

export type HudRow = { key: "fps" | "frame" | "quality" | "place"; label: string; value: string };
export type HudView = { rows: HudRow[]; text: string; ms: { p50: number; p95: number } };

const ms1 = (v: number) => (Number.isFinite(v) ? v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : "–");
const fpsOf = (ms: number) => (Number.isFinite(ms) && ms > 0 ? String(Math.round(1000 / ms)) : "–");
const int = (v: number) => (Number.isFinite(v) ? Math.round(v).toLocaleString("pt-BR") : "–");

export function formatHud(i: HudInput): HudView {
  const fps = `p50 ${ms1(i.fps.p50)} ms (${fpsOf(i.fps.p50)} fps) · p95 ${ms1(i.fps.p95)} ms (${fpsOf(i.fps.p95)} fps)`;
  const frame = `${int(i.frame.calls)} calls · ${int(i.frame.triangles)} tris`;
  const quality = `${i.quality.level} · ${Math.round(i.quality.scale * 100)}%`;
  const place = i.place ?? "–";
  const rows: HudRow[] = [
    { key: "fps", label: "quadro", value: fps },
    { key: "frame", label: "desenho", value: frame },
    { key: "quality", label: "qualidade", value: quality },
    { key: "place", label: "lugar", value: place },
  ];
  const head = i.layer ? `cripta · ${i.layer}` : "cripta";
  return { rows, ms: { p50: i.fps.p50, p95: i.fps.p95 }, text: [head, ...rows.map((r) => `${r.label}: ${r.value}`)].join("\n") };
}
