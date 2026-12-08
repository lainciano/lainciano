// Gera o Worker da portaria da entrada (src/entrada/tela/portaria.worker.ts) como um JS só em public/entrada/.
// Por quê: o Turbopack do Next 16.2 trata `new Worker(new URL("./x.ts", import.meta.url))` como arquivo estático e
// serve o .ts cru; o navegador não o executa e a sala cairia para a montagem na página (segundos de travamento).
// Roda no começo do `pnpm dev` e do `pnpm build` (encadeado no package.json; o pnpm não roda pre*). O vite vem do vitest, que é dependência do projeto.
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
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
