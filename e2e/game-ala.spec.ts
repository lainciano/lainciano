import { expect, test, type Page } from "@playwright/test";
import { lightGame } from "./helpers/light";

// Episódio 2, E1: a camada `ala` (saguão, corredor, quartos, sacada, sala de leitura) e a troca de camada pela porta
// norte da portaria e pela porta do saguão. Quadro leve (helpers/light.ts).

type CriptaWindow = Window & {
  __cripta?: {
    place: string | null;
    aimAt(id: string): boolean;
    renderer: { frames: number };
    save: { layer: string; place: string | null };
  };
};

test.describe.configure({ timeout: 300_000 });
test.skip(({ isMobile }) => isMobile, "teclado: desktop");

test.beforeEach(async ({ page }) => {
  await page.route("**/api/run", (route) =>
    route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ runId: "e2e", issuedAt: 0, token: "e2e" }) }));
  await page.addInitScript(() => {
    if (!localStorage.getItem("lainciano:som:v1")) localStorage.setItem("lainciano:som:v1", "off");
  });
});

const cripta = (page: Page) =>
  page.evaluate(() => {
    const c = (window as unknown as CriptaWindow).__cripta;
    return c ? { frames: c.renderer.frames, place: c.place, layer: c.save.layer } : null;
  });

async function ready(page: Page, layer: string, place: string) {
  await expect(page.locator("[data-game-loading]")).toHaveCount(0, { timeout: 90_000 });
  await expect.poll(() => cripta(page).then((c) => (c && c.frames > 3 ? c.layer : null)), { timeout: 90_000 }).toBe(layer);
  await expect.poll(() => cripta(page).then((c) => c?.place ?? null), { timeout: 30_000 }).toBe(place);
}

async function use(page: Page, id: string, verb: string) {
  expect(await page.evaluate((i) => (window as unknown as CriptaWindow).__cripta?.aimAt(i) ?? false, id)).toBe(true);
  await expect(page.locator("[data-game-prompt]")).toContainText(verb, { timeout: 40_000 });
  await page.keyboard.press("KeyE");
}

async function goTo(page: Page, name: string, place: string) {
  await page.keyboard.press("KeyL");
  await page.locator("[data-game-places]").getByRole("button", { name, exact: true }).click();
  await expect.poll(() => cripta(page).then((c) => c?.place ?? null), { timeout: 90_000 }).toBe(place);
}

test("ala: abre no saguão; o corredor leva às portas; o 7 gira em falso; a corrente segura o 12; a sacada não entra no 12", async ({ page }, testInfo) => {
  await lightGame(page, testInfo, { layer: "ala", place: "saguao-entrada" });
  await page.goto("/?jogo=1&debug=1&camada=ala");
  await ready(page, "ala", "saguao-entrada");

  await goTo(page, "a porta do 7", "porta-7");
  await use(page, "porta-7", "abrir");
  await expect(page.locator("[data-game-line]")).toContainText("gira em falso", { timeout: 30_000 });

  await goTo(page, "a porta do 12", "porta-12");
  await use(page, "porta-12", "abrir o 12");
  await expect(page.locator("[data-game-line]")).toContainText("corrente segura", { timeout: 30_000 });

  // o 12 fechado: a lista de lugares não o oferece; a sacada vai até a janela, que tem o trinco por dentro
  await page.keyboard.press("KeyL");
  await expect(page.locator("[data-game-places]").getByRole("button", { name: "o quarto 12", exact: true })).toHaveCount(0);
  await page.keyboard.press("KeyL");
  await goTo(page, "a janela do 12", "sacada-12");
  await use(page, "janela-12", "abrir a janela");
  await expect(page.locator("[data-game-line]")).toContainText("trinco", { timeout: 30_000 });
  // andar para dentro (norte) não atravessa a janela fechada
  await page.keyboard.down("KeyW");
  await page.waitForTimeout(2500);
  await page.keyboard.up("KeyW");
  const z = await page.evaluate(() => (window as unknown as { __cripta: { camera: { position: [number, number, number] } } }).__cripta.camera.position[2]);
  expect(z).toBeGreaterThan(-4.9);
});

test("troca de camada: a porta do saguão volta à portaria (na porta norte); aberta, a porta norte leva de novo à ala", async ({ page }, testInfo) => {
  await lightGame(page, testInfo, { layer: "ala", place: "saguao-entrada", puzzles: { ep1: { north: true, ended: true } } });
  await page.goto("/?jogo=1&debug=1");
  await ready(page, "ala", "saguao-entrada");

  await use(page, "porta-portaria", "voltar à portaria");
  await ready(page, "hotel", "porta-norte");

  await use(page, "porta-norte", "entrar no saguão");
  await ready(page, "ala", "saguao-entrada");
});

test("noite 2 (E3): o cartão do fim leva à noite seguinte; a chegada na varanda; o Vigia confia, a mestra abre a porta norte e ela leva à ala", async ({ page }, testInfo) => {
  await lightGame(page, testInfo, { layer: "hotel", place: "porta-norte", puzzles: { ep1: { master: true, trust: 3, clock: true, rain: true } } });
  await page.goto("/?jogo=1&debug=1");
  await ready(page, "hotel", "porta-norte");
  await use(page, "porta-norte", "tentar a porta");
  const card = page.locator("[data-game-reader]");
  await expect(card).toContainText("noite 1", { timeout: 60_000 });
  await card.getByRole("button", { name: "a noite seguinte" }).click();

  // a noite 2: nasce na varanda, a chegada fala por legendas e grava que foi vista
  await ready(page, "hotel", "varanda");
  expect(await page.evaluate(() => (window as unknown as { __cripta: { save: { night?: number } } }).__cripta.save.night)).toBe(2);
  await expect(page.locator("[data-game-line]")).toContainText("Vigia", { timeout: 60_000 });
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __cripta: { save: { flags: Record<string, boolean> } } }).__cripta.save.flags["chegada:vista"] ?? false), { timeout: 90_000 })
    .toBe(true);

  // a rotina: a mestra sai do Vigia (confiança já completa) e a porta norte abre sem cartão; atravessar leva à ala
  await page.evaluate(() => (window as unknown as { __cripta: { gameAct(a: unknown): void } }).__cripta.gameAct({ type: "take-master" }));
  await goTo(page, "a porta norte", "porta-norte");
  await use(page, "porta-norte", "tentar a porta");
  await expect(page.locator("[data-game-reader]")).toHaveCount(0);
  await use(page, "porta-norte", "entrar no saguão");
  await ready(page, "ala", "saguao-entrada");
});
