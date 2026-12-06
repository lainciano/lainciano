#!/usr/bin/env node
// Medição do jogo com a placa de vídeo (Chromium sem cabeça, ANGLE/GL): quadro, chamadas, memória e tempos de entrada.
// Uso: node scripts/game-measure.mjs "<query>" [largura altura] [segundos]   (usa um `next dev`/`next start` no ar: $SHOT_BASE)
import { chromium } from "@playwright/test";

const [query = "", w = "1920", h = "1080", secs = "6"] = process.argv.slice(2);
const base = process.env.SHOT_BASE ?? "http://localhost:3000";
const browser = await chromium.launch({ args: ["--ignore-gpu-blocklist", "--enable-gpu", "--use-angle=gl"] });
try {
  const page = await browser.newPage({ viewport: { width: Number(w), height: Number(h) } });
  await page.addInitScript(() => {
    localStorage.setItem("lainciano:som:v1", "off");
    localStorage.setItem("lainciano:jogo:v1", "on");
  });
  const t0 = Date.now();
  await page.goto(`${base}/?jogo=1&debug=1&${query}`);
  await page.waitForFunction(() => (window.__cripta?.renderer?.frames ?? 0) > 5, null, { timeout: 240_000 });
  const firstFrameWall = Date.now() - t0;
  await page.waitForTimeout(Number(secs) * 1000);
  const still = await page.evaluate(() => ({ ...window.__cripta.fps }));
  await page.keyboard.down("KeyW");
  await page.waitForTimeout(2500);
  const walking = await page.evaluate(() => ({ ...window.__cripta.fps }));
  await page.keyboard.up("KeyW");
  const out = await page.evaluate(() => {
    const r = window.__cripta.renderer;
    const marks = Object.fromEntries(performance.getEntriesByType("mark").filter((m) => m.name.startsWith("cripta:")).map((m) => [m.name.slice(7), Math.round(m.startTime)]));
    const res = performance.getEntriesByType("resource");
    const bytes = (re) => res.filter((x) => re.test(x.name)).reduce((n, x) => n + (x.transferSize || x.encodedBodySize || 0), 0);
    return { hd: r.hd, frame: r.frame, memory: r.memory, programs: r.programs, compileMs: r.compileMs, marks, lightBytes: bytes(/\.light\.bin/), jsBytes: bytes(/\.js(\?|$)/) };
  });
  console.log(JSON.stringify({ query, size: `${w}x${h}`, firstFrameWallMs: firstFrameWall, fpsStill: still, fpsWalking: walking, ...out }));
} finally {
  await browser.close();
}
