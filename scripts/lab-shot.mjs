#!/usr/bin/env node
// Foto de um modelo do laboratório (F4): node scripts/lab-shot.mjs <saída.png> <modelo> [largura altura]
// $LAB_JS roda na página antes da foto (ex.: "__criptaLab.setOrbit({yaw:0.6,pitch:0.2,dist:0.35})").
// Usa um `next dev` no ar ($SHOT_BASE, padrão http://localhost:3000). Fotografa a página inteira (painel incluso).
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { chromium } from "@playwright/test";

const [out, model, w = "1280", h = "720"] = process.argv.slice(2);
if (!out || !model) {
  console.error("uso: node scripts/lab-shot.mjs <saída.png> <modelo> [largura altura]");
  process.exit(2);
}
const base = process.env.SHOT_BASE ?? "http://localhost:3000";
const browser = await chromium.launch({ args: ["--ignore-gpu-blocklist", "--enable-gpu", "--use-angle=gl", "--enable-unsafe-swiftshader"] });
try {
  const page = await browser.newPage({ viewport: { width: Number(w), height: Number(h) } });
  page.on("pageerror", (e) => console.error("pageerror", e.message));
  await page.addInitScript(() => {
    localStorage.setItem("lainciano:som:v1", "off");
    localStorage.setItem("lainciano:jogo:v1", "on");
  });
  await page.goto(`${base}/?jogo=1&debug=1&lab=1&model=${model}`);
  await page.waitForFunction(() => !!window.__criptaLab?.snapshot?.(), null, { timeout: 240_000 });
  await page.waitForTimeout(2500);
  if (process.env.LAB_JS) await page.evaluate(process.env.LAB_JS);
  await page.waitForTimeout(1200);
  const live = await page.evaluate(() => window.__criptaLab.live());
  mkdirSync(dirname(out), { recursive: true });
  await page.screenshot({ path: out });
  console.log(JSON.stringify({ out, ...live }));
} finally {
  await browser.close();
}
