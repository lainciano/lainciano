import { expect, test, type Page } from "@playwright/test";
import { MAIN_HINTS } from "../src/game/layers/antessala/puzzleMain";
import { BIBLIA, OBJETOS } from "../src/game/layers/antessala/texts";
import { lightGame } from "./helpers/light";

/** `CRIPTA_BLOCKOUT=1` roda o fluxo inteiro em cinza (`&blockout=1`, V0.2.2): mesmos caminhos, caixas no lugar dos modelos. */
const BO = process.env.CRIPTA_BLOCKOUT === "1" ? "&blockout=1" : "";

// B17: o puzzle principal da Antessala ponta a ponta (celular → carta → casaco → leitor → porta norte → cartão final).
// Desktop só com teclado (E, Tab); mobile pelo mesmo caminho por toque (marco). Para mudar de lugar o teste grava o
// lugar no save e recarrega (também prova que o puzzle sobrevive ao recarregar). Quadro leve (helpers/light.ts).

type Interact = { aimedId: string | null; panels: number; mode: string; reader: { open: boolean; id: string | null } };
type CriptaWindow = Window & { __cripta?: { place: string | null; interact: Interact | null; aimAt(id: string): boolean; rotationY(name: string): number | null; setCamera(p: { x: number; y: number; z: number; yaw: number; pitch: number }): void; renderer: { frames: number } } };
type Save = { place: string | null; items: string[]; flags: Record<string, boolean>; puzzles: { antessalaMain?: { hints?: number } } };

test.describe.configure({ timeout: 240_000 });

const BENIGN = [/requestFullscreen/, /GL Driver Message/, /KHR_parallel_shader_compile/, /GPU stall/, /Failed to load resource/];
const SHOTS = "/home/lain/Imagens/lain/cripta-capturas-fase-1b/b17-puzzle-principal";

test.beforeEach(async ({ page }) => {
  await page.route("**/api/run", (route) => route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ runId: "e2e", issuedAt: 0, token: "e2e" }) }));
  await page.route("**/api/ranking", (route) => route.fulfill({ status: 503, contentType: "application/json", body: "{}" }));
  await page.addInitScript(() => {
    if (!localStorage.getItem("lainciano:som:v1")) localStorage.setItem("lainciano:som:v1", "off");
  });
});

const frames = (page: Page) => page.evaluate(() => (window as unknown as CriptaWindow).__cripta?.renderer.frames ?? 0);
const interact = (page: Page) => page.evaluate(() => (window as unknown as CriptaWindow).__cripta?.interact ?? null);
const saved = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("lainciano:jogo:save:v1") ?? "{}") as Save);
const spoken = async (page: Page) => (await page.locator("[data-game-line]").allTextContents()).join(" ");

async function boot(page: Page, place: string) {
  await page.goto(`/?jogo=1&debug=1${BO}`);
  await page.waitForLoadState("networkidle");
  await expect(page.locator("[data-game-loading]")).toHaveCount(0, { timeout: 60_000 });
  await expect.poll(() => frames(page), { timeout: 30_000 }).toBeGreaterThan(3);
  await expect.poll(() => page.evaluate(() => (window as unknown as CriptaWindow).__cripta?.place), { timeout: 30_000 }).toBe(place);
}

/** Muda o lugar do save e recarrega: o jogo reabre ali com tudo o que já foi feito. */
async function moveTo(page: Page, place: string) {
  await page.evaluate((p) => {
    const s = JSON.parse(localStorage.getItem("lainciano:jogo:save:v1") ?? "{}");
    s.place = p;
    localStorage.setItem("lainciano:jogo:save:v1", JSON.stringify(s));
  }, place);
  await page.reload();
  await boot(page, place);
}

/** Mira o objeto, espera o aviso e age: E no desktop, toque no mobile. */
async function use(page: Page, id: string, isMobile: boolean) {
  expect(await page.evaluate((i) => (window as unknown as CriptaWindow).__cripta?.aimAt(i) ?? false, id)).toBe(true);
  await expect.poll(async () => (await interact(page))?.aimedId, { timeout: 40_000 }).toBe(id);
  if (isMobile) {
    const box = await page.locator("[data-game-stage]").boundingBox();
    if (!box) throw new Error("sem palco");
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  } else {
    await expect(page.locator("[data-game-prompt]")).toBeVisible({ timeout: 40_000 });
    await page.keyboard.press("e");
  }
}

async function closePanel(page: Page, isMobile: boolean) {
  await expect.poll(async () => (await interact(page))?.panels ?? 0, { timeout: 30_000 }).toBeGreaterThan(0);
  if (isMobile) await page.locator("[data-reader-close]").first().click();
  else await page.keyboard.press("e");
  await expect.poll(async () => (await interact(page))?.panels ?? 1, { timeout: 30_000 }).toBe(0);
}

const LEAVES = ["porta-norte-folha-o", "porta-norte-folha-l"];
const leafAngles = (page: Page) => page.evaluate((names) => names.map((n) => (window as unknown as CriptaWindow).__cripta?.rotationY(n) ?? null), LEAVES);
/** As duas folhas giradas de verdade (> 1,4 rad, para lados opostos): prova a porta aberta pela cena, não pela flag. */
async function expectLeavesOpen(page: Page) {
  await expect.poll(async () => (await leafAngles(page)).map((a) => Math.abs(a ?? 0)).every((a) => a > 1.4), { timeout: 20_000 }).toBe(true);
  const [o, l] = await leafAngles(page);
  expect(Math.sign(o ?? 0)).toBe(-Math.sign(l ?? 0));
}

test("caminho ponta a ponta: celular, carta, casaco, leitor, porta e cartão final", async ({ page, isMobile }, testInfo) => {
  const errors: string[] = [];
  page.on("console", (m) => {
    if ((m.type() === "error" || m.type() === "warning") && !BENIGN.some((re) => re.test(m.text()))) errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  await lightGame(page, testInfo, { place: "balcao" }, { once: true });
  await boot(page, "balcao");

  // Tab antes do celular não abre nada
  if (!isMobile) {
    await page.keyboard.press("Tab");
    await page.waitForTimeout(600);
    expect((await interact(page))?.mode).toBe("walk");
  }
  await use(page, "celular", isMobile);
  await expect.poll(async () => (await saved(page)).flags["antessala:celular"]).toBe(true);
  await expect.poll(() => spoken(page)).toContain(BIBLIA.sms);
  if (!isMobile) {
    await page.keyboard.press("Tab");
    await expect.poll(async () => (await interact(page))?.mode, { timeout: 20_000 }).toBe("phone");
    await page.keyboard.press("Tab");
    await expect.poll(async () => (await interact(page))?.mode, { timeout: 20_000 }).toBe("walk");
  }
  await use(page, "carta", isMobile);
  await expect.poll(async () => (await interact(page))?.reader.id).toBe("carta");
  await closePanel(page, isMobile);
  expect((await saved(page)).flags["lido:carta"]).toBe(true);
  expect((await saved(page)).puzzles.antessalaMain).toMatchObject({ phoneTaken: true });

  // leitor sem cartão: fala e nada muda
  await moveTo(page, "porta-norte");
  await use(page, "leitor", isMobile);
  await expect.poll(() => spoken(page)).toContain("Sem cartão");
  expect((await saved(page)).flags["antessala:porta-norte"]).toBeUndefined();

  // casaco: o cartão, que sobrevive ao recarregar
  await moveTo(page, "cabideiro");
  await use(page, "casaco", isMobile);
  await expect.poll(async () => (await saved(page)).items).toContain("cartao");
  await moveTo(page, "porta-norte");
  expect((await saved(page)).items).toContain("cartao");
  await page.screenshot({ path: `${SHOTS}/porta-fechada-${testInfo.project.name}.png` });

  // leitor com o cartão: saldo, LED verde, porta abre, cartão final em minutos
  await use(page, "leitor", isMobile);
  await expect.poll(() => spoken(page)).toContain(BIBLIA.leitor);
  await expect.poll(async () => (await saved(page)).flags["antessala:porta-norte"]).toBe(true);
  await page.waitForTimeout(isMobile ? 2500 : 1500);
  await page.screenshot({ path: `${SHOTS}/porta-abrindo-${testInfo.project.name}.png` });
  await expect.poll(async () => (await interact(page))?.reader.id, { timeout: 90_000 }).toBe("fim-camada-01");
  await expect(page.locator("[data-game-reader]").first()).toContainText(/\d+ minutos?/, { timeout: 20_000 });
  expect((await saved(page)).flags["antessala:fim"]).toBe(true);
  await closePanel(page, isMobile);
  await page.screenshot({ path: `${SHOTS}/porta-aberta-${testInfo.project.name}.png` });
  await expectLeavesOpen(page);

  // recarregar: a porta continua aberta (as folhas no ângulo, não só a flag) e o leitor, verde
  await page.reload();
  await boot(page, "porta-norte");
  await expectLeavesOpen(page);
  expect((await saved(page)).flags["antessala:porta-norte"]).toBe(true);
  expect(errors).toEqual([]);
  expect(OBJETOS.leitorSemCartao.length).toBeGreaterThan(0);
});

test("pistas por SMS (hintgap=2): as 3 chegam e a 3ª nomeia o casaco", async ({ page, isMobile }, testInfo) => {
  test.skip(isMobile, "escada: desktop");
  await lightGame(page, testInfo, { place: "balcao" }, { once: true });
  await page.goto(`/?jogo=1&debug=1&hintgap=2${BO}`);
  await page.waitForLoadState("networkidle");
  await expect(page.locator("[data-game-loading]")).toHaveCount(0, { timeout: 60_000 });
  await expect.poll(async () => (await saved(page)).puzzles.antessalaMain?.hints ?? 0, { timeout: 120_000 }).toBe(3);
  expect(MAIN_HINTS[2]).toMatch(/casaco/);
});

test("@slow porta norte aberta: o vão visível (foto, sem baseline)", async ({ page, isMobile }, testInfo) => {
  test.skip(isMobile, "foto: desktop");
  await lightGame(page, testInfo, { place: "porta-norte", flags: { "antessala:celular": true, "antessala:porta-norte": true, "antessala:fim": true }, items: ["cartao"] }, { once: true });
  await boot(page, "porta-norte");
  await expectLeavesOpen(page);
  // de frente para o vão, um pouco afastado: as duas folhas abertas e o corredor escuro entre elas
  await page.evaluate(() => (window as unknown as CriptaWindow).__cripta?.setCamera({ x: 0.1, y: 1.45, z: -0.2, yaw: 0, pitch: 0.02 }));
  const before = await frames(page);
  await expect.poll(() => frames(page), { timeout: 30_000 }).toBeGreaterThan(before + 3);
  await page.screenshot({ path: `${SHOTS}/vao-aberto-${testInfo.project.name}.png` });
});
