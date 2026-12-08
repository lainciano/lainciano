// Pré-monta a portaria do jogo para a entrada do site e grava o pacote em public/entrada-sala/portaria.pack.
// Por quê (pedido do dono, 08/12: a entrada pronta em até 4 s): montar a sala no navegador do visitante custa 7–30 s de
// CPU (as texturas da prova B são pintadas em canvas de 1024–2048 px). Aqui ela é montada uma vez, pelo mesmo Worker que
// a página usaria (public/entrada/portaria.worker.js), e sai como dados prontos: malhas, materiais e texturas em WebP
// reduzidas (a entrada vê a sala de longe e no escuro). A página só baixa, decodifica e sobe à placa.
// Rodar de novo quando a planta ou a luz da camada `hotel` mudar: `pnpm entrada:bake` (o `pnpm dev`/`build` avisa
// quando o Worker mudou e o pacote ficou velho).
//
// Formato (lido por `src/entrada/tela/portaria.pack.ts`):
//   gzip de: "PSALA1\0\0" | u32 LE tamanho do cabeçalho | cabeçalho JSON (utf-8) | preenchimento até múltiplo de 8 | blocos
//   (gzip feito aqui: servido como application/octet-stream, o CDN não comprime; a página abre com DecompressionStream)
//   cabeçalho = { v, worker (sha-256 do Worker), maxTex, blobs: [[início, tamanho], ...], pack }
//   no `pack`, cada array tipado vira { $b: bloco, t: "Float32Array" } e cada imagem vira { $img: bloco } (image/webp).
//   As normais soltas viram Int8 normalizado (¼ do tamanho; a diferença não se vê numa sala de fundo).
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { gzipSync } from "node:zlib";
import { createRequire } from "node:module";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const MAX_TEX = Number(process.env.ENTRADA_MAX_TEX || 512);
const QUALITY = 0.9;
const OUT = join(root, "public/entrada-sala/portaria.pack");

execFileSync(process.execPath, [join(root, "scripts/build-entrada-worker.mjs")], { stdio: "inherit" });
const workerHash = createHash("sha256").update(readFileSync(join(root, "public/entrada/portaria.worker.js"))).digest("hex");

const types = { ".js": "text/javascript", ".bin": "application/octet-stream", ".html": "text/html" };
const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (path === "/__bake") return res.writeHead(200, { "content-type": "text/html" }).end("<!doctype html><title>bake</title>");
  const file = normalize(join(root, "public", path));
  if (!file.startsWith(join(root, "public")) || !existsSync(file) || !statSync(file).isFile()) return res.writeHead(404).end();
  res.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream" });
  createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const origin = `http://127.0.0.1:${server.address().port}`;

const require = createRequire(join(root, "package.json"));
const { chromium } = require("@playwright/test");
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  page.on("console", (m) => m.type() === "error" && console.error("[página]", m.text()));
  await page.goto(`${origin}/__bake`);
  const result = await page.evaluate(
    async ({ maxTex, quality, worker }) => {
      const pack = await new Promise((resolve, reject) => {
        const w = new Worker("/entrada/portaria.worker.js");
        w.onerror = (e) => reject(new Error(e.message));
        w.onmessage = (e) => (e.data.pack ? resolve(e.data.pack) : reject(new Error(e.data.error)));
        w.postMessage("montar");
      });
      const blobs = [];
      const jobs = [];
      const imageIds = new Set();
      let texIn = 0;
      const encodeImage = (bitmap) => {
        const id = blobs.length;
        blobs.push(null);
        imageIds.add(id);
        const k = Math.min(1, maxTex / Math.max(bitmap.width, bitmap.height));
        const w = Math.max(1, Math.round(bitmap.width * k));
        const h = Math.max(1, Math.round(bitmap.height * k));
        texIn += bitmap.width * bitmap.height * 4;
        const c = new OffscreenCanvas(w, h);
        const g = c.getContext("2d");
        g.imageSmoothingQuality = "high";
        g.drawImage(bitmap, 0, 0, w, h);
        jobs.push(c.convertToBlob({ type: "image/webp", quality }).then(async (b) => (blobs[id] = new Uint8Array(await b.arrayBuffer()))));
        return { $img: id };
      };
      const walk = (v) => {
        if (v instanceof ImageBitmap) return encodeImage(v);
        if (ArrayBuffer.isView(v)) {
          blobs.push(new Uint8Array(v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength)));
          return { $b: blobs.length - 1, t: v.constructor.name };
        }
        if (Array.isArray(v)) return v.map(walk);
        if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
        return v;
      };
      for (const g of pack.geometries)
        for (const a of g.attrs)
          if (a.name === "normal" && a.array instanceof Float32Array) {
            a.array = Int8Array.from(a.array, (x) => Math.max(-127, Math.min(127, Math.round(x * 127))));
            a.normalized = true;
          }
      const json = walk(pack);
      await Promise.all(jobs);
      let at = 0;
      const table = blobs.map((b) => {
        const entry = [at, b.byteLength];
        at += Math.ceil(b.byteLength / 8) * 8;
        return entry;
      });
      const header = new TextEncoder().encode(JSON.stringify({ v: 1, worker, maxTex, blobs: table, pack: json }));
      const headStart = 12;
      const dataStart = Math.ceil((headStart + header.byteLength) / 8) * 8;
      const out = new Uint8Array(dataStart + at);
      out.set(new TextEncoder().encode("PSALA1\0\0"), 0);
      new DataView(out.buffer).setUint32(8, header.byteLength, true);
      out.set(header, headStart);
      blobs.forEach((b, i) => out.set(b, dataStart + table[i][0]));
      let s = "";
      for (let i = 0; i < out.length; i += 0x8000) s += String.fromCharCode(...out.subarray(i, i + 0x8000));
      const images = blobs.filter((_, i) => imageIds.has(i));
      return { b64: btoa(s), stats: pack.stats, textures: pack.textures.length, texIn, imageBytes: images.reduce((n, b) => n + b.byteLength, 0) };
    },
    { maxTex: MAX_TEX, quality: QUALITY, worker: workerHash },
  );
  const raw = Buffer.from(result.b64, "base64");
  const bytes = gzipSync(raw, { level: 9 });
  mkdirSync(join(root, "public/entrada-sala"), { recursive: true });
  writeFileSync(OUT, bytes);
  const mb = (n) => `${(n / 1048576).toFixed(2)} MB`;
  console.log(`entrada: ${OUT.replace(root, "")} ${mb(bytes.length)} em gzip, ${mb(raw.length)} aberto (texturas ${result.textures}, WebP ${mb(result.imageBytes)} de ${mb(result.texIn)} crus, até ${MAX_TEX} px); montagem ${JSON.stringify(result.stats)}`);
} finally {
  await browser.close();
  server.close();
}
