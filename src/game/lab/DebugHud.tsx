"use client";

import { useEffect, useRef, useState } from "react";
import { formatHud, type HudView } from "./hud";
import "./hud.css";

/**
 * Painel de números do `?debug=1&hud=1` (V0.1.3, só debug): lê `window.__cripta` a cada 0,5 s. Rótulos literais: é
 * ferramenta de desenvolvimento. O botão copia o texto (no celular via http da rede local não há `navigator.clipboard`:
 * cai no `execCommand`).
 */
const EMPTY: HudView = formatHud({ fps: { p50: 0, p95: 0 }, frame: { calls: 0, triangles: 0 }, quality: { level: "–", scale: 0 }, place: null });

function read(): HudView {
  const c = window.__cripta;
  if (!c) return EMPTY;
  const { calls, triangles } = c.renderer.frame;
  return formatHud({ fps: c.fps, frame: { calls, triangles }, quality: { level: c.renderer.hd.level, scale: c.renderer.hd.scale }, place: c.place, layer: c.layer });
}

async function copy(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* cai no plano B */
  }
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

export default function DebugHud() {
  const rootRef = useRef<HTMLElement>(null);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    // Escreve direto no DOM, na mesma tarefa da leitura: o que está na tela é o que `__cripta` dizia naquele instante.
    const tick = () => {
      for (const r of read().rows) {
        const el = rootRef.current?.querySelector(`[data-hud="${r.key}"]`);
        if (el && el.textContent !== r.value) el.textContent = r.value;
      }
    };
    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, []);

  return (
    <aside ref={rootRef} data-game-hud aria-label="números de desempenho (debug)">
      <dl>
        {EMPTY.rows.map((r) => (
          <div key={r.key}>
            <dt>{r.label}</dt>
            <dd data-hud={r.key} suppressHydrationWarning>
              {r.value}
            </dd>
          </div>
        ))}
      </dl>
      <button
        type="button"
        className="focus-ring"
        data-hud-copy
        onClick={() => {
          void copy(read().text).then((ok) => {
            setNote(ok ? "copiado" : "não copiou");
            window.setTimeout(() => setNote(null), 1500);
          });
        }}
      >
        {note ?? "copiar"}
      </button>
    </aside>
  );
}
