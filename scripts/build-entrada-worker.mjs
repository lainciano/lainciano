// Gera o Worker da portaria da entrada (src/entrada/tela/portaria.worker.ts) como um JS só em public/entrada/.
// Por quê: o Turbopack do Next 16.2 trata `new Worker(new URL("./x.ts", import.meta.url))` como arquivo estático e
// serve o .ts cru; o navegador não o executa e a sala cairia para a montagem na página (segundos de travamento).
// Roda no começo do `pnpm dev` e do `pnpm build` (encadeado no package.json; o pnpm não roda pre*). O vite vem do vitest, que é dependência do projeto.
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const require = createRequire(import.meta.url);
const viteEntry = createRequire(require.resolve("vitest/package.json")).resolve("vite");
const { build } = await import(viteEntry);

const out = await build({
  configFile: false,
  root,
  logLevel: "warn",
  resolve: { alias: { "@": `${root}src` } },
  define: { "process.env.NODE_ENV": '"production"' },
  build: {
    write: false,
    minify: true,
    target: "es2022",
    lib: { entry: `${root}src/entrada/tela/portaria.worker.ts`, formats: ["iife"], name: "portaria" },
  },
});
const code = [out].flat()[0].output[0].code;
mkdirSync(`${root}public/entrada`, { recursive: true });
writeFileSync(`${root}public/entrada/portaria.worker.js`, code);
console.log(`entrada: public/entrada/portaria.worker.js ${Math.round(code.length / 1024)} KB`);

// A sala pré-montada (scripts/entrada-bake.mjs) guarda o hash do Worker que a montou: se o Worker mudou (planta, luz ou
// peças da camada `hotel`), a entrada mostraria uma sala velha.
const pack = `${root}public/entrada-sala/portaria.pack`;
if (existsSync(pack)) {
  try {
    const raw = gunzipSync(readFileSync(pack));
    const header = JSON.parse(raw.subarray(12, 12 + raw.readUInt32LE(8)).toString("utf8"));
    if (header.worker !== createHash("sha256").update(code).digest("hex"))
      console.warn("\x1b[33mentrada: a sala pré-montada (public/entrada-sala/portaria.pack) está velha: rode `pnpm entrada:bake`\x1b[0m");
  } catch (e) {
    console.warn(`entrada: não deu para ler public/entrada-sala/portaria.pack (${e.message}): rode \`pnpm entrada:bake\``);
  }
} else console.warn("entrada: falta public/entrada-sala/portaria.pack (a sala será montada no navegador): rode `pnpm entrada:bake`");
