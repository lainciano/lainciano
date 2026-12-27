#!/usr/bin/env node
// Assa a luz de uma camada do jogo (spec do transplante §3.3).
// Uso: pnpm game:bake <camada> [rascunho|final]
// Sobe `next dev` na porta 3210, abre a camada com ?hd=1&assar=<qualidade> num Chromium sem cabeça (Playwright),
// espera o assador e grava public/game/<camada>/sala.light.bin e sala.light.json, e, se a camada tiver casca com
// lightmap (A2), sala.lightmap.bin (gzip). Sai com 1 se houver pedaço sem nome, se a luz passar de 3 MB ou o
// lightmap de 1,5 MB.
import { spawn, execSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { chromium } from "@playwright/test";

const [layer, quality = "rascunho"] = process.argv.slice(2);
if (!layer || !["rascunho", "final"].includes(quality)) {
  console.error("uso: pnpm game:bake <camada> [rascunho|final]");
  process.exit(2);
}
const PORT = 3210;
const MAX_BYTES = 3 * 1024 * 1024;
const MAX_LIGHTMAP = 1.5 * 1024 * 1024;
try {
  if (execSync(`ss -ltn 'sport = :${PORT}'`).toString().split("\n").length > 2) {
    console.error(`a porta ${PORT} está ocupada`);
    process.exit(2);
  }
} catch {
  /* sem `ss`: segue */
}

// Um `next dev` já no ar ($BAKE_BASE, ou a porta 3000) é usado direto; o Next 16 não sobe um segundo na mesma pasta.
const existing = process.env.BAKE_BASE ?? "http://localhost:3000";
let running = false;
try {
  running = (await fetch(existing)).ok;
} catch {
  running = false;
}
const server = running ? null : spawn("pnpm", ["exec", "next", "dev", "-p", String(PORT)], { stdio: ["ignore", "pipe", "pipe"], detached: true });
let base = running ? existing : `http://localhost:${PORT}`;
const reuse = !server ? Promise.resolve(null) : new Promise((resolve) => {
  let text = "";
  const read = (chunk) => {
    text += chunk.toString();
    const m = /Another next dev server is already running[\s\S]*?Local:\s*(http:\/\/\S+)/.exec(text);
    if (m) resolve(m[1]);
  };
  server.stdout.on("data", read);
  server.stderr.on("data", read);
  server.on("exit", () => resolve(null));
});
const stop = () => {
  if (!server) return;
  try {
    process.kill(-server.pid, "SIGTERM");
  } catch {
    /* já saiu */
  }
};
process.on("exit", stop);

const other = await Promise.race([reuse, new Promise((r) => setTimeout(() => r(null), 30000))]);
if (other) {
  base = other;
  console.log(`usando o next dev que já está no ar: ${base}`);
}
for (let i = 0; i < 240; i++) {
  try {
    if ((await fetch(base)).ok) break;
  } catch {
    /* ainda subindo */
  }
  await new Promise((r) => setTimeout(r, 500));
}

const browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
try {
  const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
  page.on("console", (m) => {
    if (m.type() === "error") console.error("[página]", m.text());
  });
  await page.goto(`${base}/?jogo=1&debug=1&camada=${layer}&hd=1&nivel=baixo&assar=${quality}`);
  await page.waitForFunction(() => !!window.__criptaBake, null, { timeout: 900_000 });
  const out = await page.evaluate(async () => {
    const { bytes, report, lightmap } = await window.__criptaBake;
    const b64 = (b) => {
      let bin = "";
      for (let i = 0; i < b.length; i += 0x8000) bin += String.fromCharCode(...b.subarray(i, i + 0x8000));
      return btoa(bin);
    };
    return { b64: b64(bytes), report, lm: lightmap ? b64(lightmap) : null };
  });
  // O assado final pode levar dezenas de minutos: o evaluate acima não tem prazo próprio.
  const bytes = Buffer.from(out.b64, "base64");
  const dir = `public/game/${layer}`;
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}/sala.light.bin`, bytes);
  if (out.lm) {
    const lm = gzipSync(Buffer.from(out.lm, "base64"), { level: 9 });
    writeFileSync(`${dir}/sala.lightmap.bin`, lm);
    out.report.lightmap.bytes = lm.length;
    if (lm.length > MAX_LIGHTMAP) {
      console.error(`lightmap com ${lm.length} bytes passa do teto de ${MAX_LIGHTMAP}`);
      process.exitCode = 1;
    }
  } else rmSync(`${dir}/sala.lightmap.bin`, { force: true });
  writeFileSync(`${dir}/sala.light.json`, JSON.stringify(out.report, null, 2) + "\n");
  console.log(JSON.stringify(out.report, null, 2));
  if (out.report.flatChunks > 0) {
    console.error(`${out.report.flatChunks} malha(s) sem nome`);
    process.exitCode = 1;
  }
  if (bytes.length > MAX_BYTES) {
    console.error(`luz com ${bytes.length} bytes passa do teto de ${MAX_BYTES}`);
    process.exitCode = 1;
  }
} finally {
  await browser.close();
  stop();
}
