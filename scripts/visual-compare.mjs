#!/usr/bin/env node
// Fotos lado a lado do jogo e da referência aprovada (prova B2 / Antessala completa), mesmo ponto e mesmo olhar,
// para o juiz visual (.claude/agents/juiz-visual.md). Só leitura do código; escreve PNGs na pasta de saída.
//
// Uso: node scripts/visual-compare.mjs <pasta-de-saída> [vistas] [largura altura]
//   vistas: lista separada por vírgula de pontos `nome:x:z:yaw:pitch` (yaw 0 olha para −z, como nos dois motores),
//           ou nomes prontos de VIEWS abaixo. Padrão: todas as VIEWS.
// O jogo vem de um `next dev` no ar ($GAME_BASE, padrão http://localhost:3000), no nível alto, sem prólogo.
// $GAME_QUERY soma parâmetros de debug à URL do jogo (ex.: `&chuva=1&raio=1&vapor=1`, F1).
// A referência vem de $REF_BASE (padrão: sobe um servidor estático em docs/superpowers/specs/assets/cripta/).
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";
import { chromium } from "@playwright/test";

/** Vistas canônicas da portaria (mesmas coordenadas nos dois motores; olho a 1,6 m). */
const VIEWS = {
  entrada: { x: 0.3, z: 2.24, yaw: -Math.atan2(0.07, 1), pitch: -0.07 },
  balcao: { x: -0.4, z: 0.9, yaw: -0.75, pitch: -0.2 },
  janela: { x: 0.6, z: 0.4, yaw: 1.25, pitch: 0.0 },
  "porta-norte": { x: 0.1, z: 1.4, yaw: 0.0, pitch: 0.05 },
  relogio: { x: 0.2, z: 0.2, yaw: 0.55, pitch: 0.1 },
  canto: { x: 1.6, z: 1.9, yaw: 0.75, pitch: -0.1 },
};

const [outDir, viewsArg = "", w = "1280", h = "720"] = process.argv.slice(2);
if (!outDir) {
  console.error("uso: node scripts/visual-compare.mjs <pasta> [vistas] [largura altura]");
  process.exit(2);
}
const views = (viewsArg ? viewsArg.split(",") : Object.keys(VIEWS)).map((v) => {
  if (VIEWS[v]) return { name: v, ...VIEWS[v] };
  const [name, x, z, yaw, pitch] = v.split(":");
  return { name, x: Number(x), z: Number(z), yaw: Number(yaw), pitch: Number(pitch) };
});
mkdirSync(outDir, { recursive: true });

const ROOT = new URL("../docs/superpowers/specs/assets/cripta/", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg" };
let server = null;
let refBase = process.env.REF_BASE;
if (!refBase) {
  server = createServer((req, res) => {
    const path = normalize(join(ROOT, decodeURIComponent(new URL(req.url, "http://x").pathname)));
    if (!path.startsWith(ROOT)) return res.writeHead(403).end();
    try {
      if (!statSync(path).isFile()) throw new Error("dir");
      res.writeHead(200, { "content-type": TYPES[extname(path)] ?? "application/octet-stream" }).end(readFileSync(path));
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  refBase = `http://127.0.0.1:${server.address().port}`;
}
const gameBase = process.env.GAME_BASE ?? "http://localhost:3000";
const ARGS = ["--ignore-gpu-blocklist", "--enable-gpu", "--use-angle=gl", "--enable-unsafe-swiftshader"];
const browser = await chromium.launch({ args: ARGS });
const report = { gpu: null, views: [] };
try {
  // referência: a Antessala completa (mesma planta)
  const ref = await browser.newPage({ viewport: { width: Number(w), height: Number(h) } });
  await ref.goto(`${refBase}/antessala-hd/antessala.html`);
  await ref.waitForFunction(() => window.__sala?.ready === true, null, { timeout: 240_000 });
  await ref.evaluate((hour) => {
    window.__sala.start();
    // o jogo é de madrugada (04:43): a referência na mesma hora ($REF_HOUR: noite | entardecer | dia)
    window.__sala.alive?.setHour?.(hour);
    const st = document.createElement("style");
    st.textContent = "button, [role=toolbar], nav { visibility: hidden !important; }";
    document.head.append(st);
  }, process.env.REF_HOUR ?? "noite");
  await ref.waitForTimeout(4000);
  // jogo: nível alto, sem prólogo, sem mãos na foto
  const game = await browser.newPage({ viewport: { width: Number(w), height: Number(h) } });
  await game.addInitScript(() => {
    localStorage.setItem("lainciano:som:v1", "off");
    localStorage.setItem("lainciano:jogo:v1", "on");
  });
  await game.goto(`${gameBase}/?jogo=1&debug=1&prologo=0&nivel=alto${process.env.GAME_QUERY ?? ""}`);
  await game.waitForFunction(() => (window.__cripta?.renderer?.frames ?? 0) > 30, null, { timeout: 240_000 });
  // sem mãos e, por padrão, sem lanterna (a referência não tem; $FLASH=on mantém)
  await game.evaluate((keep) => {
    window.__cripta.hands?.(false);
    if (!keep) window.__cripta.scene?.traverse?.((o) => o.isSpotLight && o.userData.fog === true && (o.visible = false));
  }, process.env.FLASH === "on");
  report.gpu = await game.evaluate(() => {
    const g = document.createElement("canvas").getContext("webgl2");
    const e = g?.getExtension("WEBGL_debug_renderer_info");
    return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : "?";
  });
  for (const v of views) {
    await ref.evaluate((p) => {
      Object.assign(window.__sala.player, { x: p.x, z: p.z, yaw: p.yaw, pitch: p.pitch, vx: 0, vz: 0 });
      if (window.__sala.post?.world) window.__sala.post.world.cut = true;
    }, v);
    await game.evaluate((p) => window.__cripta.setCamera({ x: p.x, y: 1.6, z: p.z, yaw: p.yaw, pitch: p.pitch }), v);
    // acúmulo da névoa e exposição assentam
    await ref.waitForTimeout(2500);
    await game.waitForTimeout(2500);
    const refPng = `${outDir}/${v.name}-referencia.png`;
    const gamePng = `${outDir}/${v.name}-jogo.png`;
    await (await ref.$("canvas")).screenshot({ path: refPng });
    const shot = await game.evaluate(
      () =>
        new Promise((resolve) => {
          const canvas = document.querySelector("[data-game-canvas]");
          const off = window.__cripta.onFrame(() =>
            queueMicrotask(() => {
              off();
              resolve({ url: canvas.toDataURL("image/png"), frame: window.__cripta.renderer.frame, fps: window.__cripta.fps, hd: window.__cripta.renderer.hd });
            }),
          );
        }),
    );
    writeFileSync(gamePng, Buffer.from(shot.url.split(",")[1], "base64"));
    report.views.push({ ...v, referencia: refPng, jogo: gamePng, calls: shot.frame.calls, triangles: shot.frame.triangles, fps: shot.fps, nivel: shot.hd?.level });
  }
  writeFileSync(`${outDir}/relatorio.json`, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
} finally {
  await browser.close();
  server?.close();
}
