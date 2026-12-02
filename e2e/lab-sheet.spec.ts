import { mkdirSync, writeFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { LAB_IDS, labMeta } from "../src/game/lab/registry";

// V0.1.3: folha de contato da camada (`?lab=1&sheet=antessala`): uma célula por modelo do grupo, frente e 3/4.
// Grava `test-results/folha-antessala.png` + `.json`. Só roda com `--grep @sheet` (é lenta: um modelo por vez).
test.describe.configure({ timeout: 600_000 });

test("@sheet folha de contato da antessala", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "ferramenta de desktop");
  await page.addInitScript(() => localStorage.setItem("lainciano:som:v1", "off"));
  const ids = LAB_IDS.filter((id) => labMeta(id).group === "antessala");
  await page.goto("/?jogo=1&debug=1&lab=1&sheet=antessala");
  await expect.poll(() => page.evaluate(() => (window as unknown as { __criptaSheet?: { done: boolean } }).__criptaSheet?.done === true), { timeout: 560_000, intervals: [2000] }).toBe(true);
  const out = await page.evaluate(() => {
    const data = (window as unknown as { __criptaSheet: unknown }).__criptaSheet;
    const cv = document.querySelector<HTMLCanvasElement>("canvas[data-lab-sheet]");
    return { data, png: cv?.toDataURL("image/png") ?? null };
  });
  const data = out.data as { ids: string[]; cells: { id: string }[] };
  expect(out.png).toBeTruthy();
  expect(data.cells.length).toBe(ids.length);
  expect(data.cells.map((c) => c.id)).toEqual(ids);
  mkdirSync("test-results", { recursive: true });
  writeFileSync("test-results/folha-antessala.png", Buffer.from(out.png!.split(",")[1], "base64"));
  writeFileSync("test-results/folha-antessala.json", JSON.stringify(data, null, 1));
});
