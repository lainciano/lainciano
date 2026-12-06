#!/usr/bin/env node
// Foto do canvas do jogo (a imagem do render, sem a interface), para o portão do dono e o relatório.
// Uso: node scripts/game-shot.mjs <saída.png> "<query>" [largura altura]
//   ex.: node scripts/game-shot.mjs docs/.../t0/hd-entrada.png "camada=cinza&hd=1&place=entrada" 1920 1080
// Usa um `next dev` que já esteja no ar (http://localhost:3000 ou $SHOT_BASE). Tenta a placa de vídeo de verdade
// (ANGLE/GL); o nome da placa usada sai no console. A captura é feita logo depois do render, no mesmo quadro.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { chromium } from "@playwright/test";

const [out, query = "", w = "1280", h = "720"] = process.argv.slice(2);
if (!out) {
  console.error('uso: node scripts/game-shot.mjs <saída.png> "<query>" [largura altura]');
  process.exit(2);
}
const base = process.env.SHOT_BASE ?? "http://localhost:3000";
const browser = await chromium.launch({ args: ["--ignore-gpu-blocklist", "--enable-gpu", "--use-angle=gl", "--enable-unsafe-swiftshader"] });
try {
  const page = await browser.newPage({ viewport: { width: Number(w), height: Number(h) } });
  await page.addInitScript(() => {
    localStorage.setItem("lainciano:som:v1", "off");
    localStorage.setItem("lainciano:jogo:v1", "on");
  });
  await page.goto(`${base}/?jogo=1&debug=1&${query}`);
  await page.waitForFunction(() => (window.__cripta?.renderer?.frames ?? 0) > 30, null, { timeout: 240_000 });
  await page.evaluate(() => window.__cripta.hands?.(false));
  // $SHOT_JS: um trecho de JS rodado na página antes da foto (câmera, pose do cachorro…)
  if (process.env.SHOT_JS) await page.evaluate(process.env.SHOT_JS);
  await page.waitForTimeout(1500);
  const shot = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const canvas = document.querySelector("[data-game-canvas]");
        const off = window.__cripta.onFrame(() =>
          queueMicrotask(() => {
            off();
            resolve({ url: canvas.toDataURL("image/png"), gpu: window.__cripta.renderer.hd ?? null, frame: window.__cripta.renderer.frame });
          }),
        );
      }),
  );
  const gl = await page.evaluate(() => {
    const g = document.createElement("canvas").getContext("webgl2");
    const e = g?.getExtension("WEBGL_debug_renderer_info");
    return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : "?";
  });
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, Buffer.from(shot.url.split(",")[1], "base64"));
  console.log(JSON.stringify({ out, gpu: gl, hd: shot.gpu, calls: shot.frame.calls, triangles: shot.frame.triangles }));
} finally {
  await browser.close();
}
