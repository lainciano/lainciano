import { expect, test, type Page } from "@playwright/test";
import { BIBLIA, OBJETOS } from "../src/game/layers/antessala/texts";
import { lightGame } from "./helpers/light";

// B16: os objetos da Antessala (teclado, desktop). Cada lugar abre o jogo parado nele; `aimAt(id)` vira o olhar pelo mesmo
// caminho do ciclo; o aviso tem de aparecer (de perto) e o E tem de produzir fala, painel ou estado no save.

type Interact = { aimedId: string | null; panels: number; mode: string; reader: { open: boolean; id: string | null } };
type CriptaWindow = Window & {
  __cripta?: { place: string | null; interact: Interact | null; aimAt(id: string): boolean; camera: { position: [number, number, number] }; renderer: { frames: number; postMode: number } };
};

test.describe.configure({ timeout: 180_000 });
test.skip(({ isMobile }) => isMobile, "objetos com teclado: desktop");

const BENIGN = [/requestFullscreen/, /GL Driver Message/, /KHR_parallel_shader_compile/, /GPU stall/, /Failed to load resource/];

test.beforeEach(async ({ page }) => {
  await page.route("**/api/run", (route) => route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ runId: "e2e", issuedAt: 0, token: "e2e" }) }));
  await page.addInitScript(() => {
    if (!localStorage.getItem("lainciano:som:v1")) localStorage.setItem("lainciano:som:v1", "off");
  });
});

async function hydrated(page: Page) {
  await page.waitForLoadState("networkidle");
  await page.waitForFunction(() => {
    const main = document.querySelector("main");
    return !!main && Object.keys(main).some((key) => key.startsWith("__reactFiber"));
  });
}

async function openAt(page: Page, testInfo: Parameters<typeof lightGame>[1], place: string, flags: Record<string, boolean> = {}, items: string[] = []) {
  const errors: string[] = [];
  page.on("console", (m) => {
    if ((m.type() === "error" || m.type() === "warning") && !BENIGN.some((re) => re.test(m.text()))) errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  await lightGame(page, testInfo, { place, flags, items }, { once: true });
  await page.goto("/?jogo=1&debug=1");
  await hydrated(page);
  await expect(page.locator("[data-game-loading]")).toHaveCount(0, { timeout: 60_000 });
  await expect.poll(() => page.evaluate(() => (window as unknown as CriptaWindow).__cripta?.place), { timeout: 30_000 }).toBe(place);
  return errors;
}

const interact = (page: Page) => page.evaluate(() => (window as unknown as CriptaWindow).__cripta?.interact ?? null);
const aimAt = (page: Page, id: string) => page.evaluate((i) => (window as unknown as CriptaWindow).__cripta?.aimAt(i) ?? false, id);
const savedGame = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("lainciano:jogo:save:v1") ?? "{}") as { items: string[]; flags: Record<string, boolean> });
const spoken = async (page: Page) => (await page.locator("[data-game-line]").allTextContents()).join(" ");

/** Mira o objeto, espera o aviso (de perto) e aperta E. */
async function use(page: Page, id: string, verb: string) {
  expect(await aimAt(page, id)).toBe(true);
  await expect(page.locator("[data-game-prompt]")).toContainText(verb, { timeout: 40_000 });
  expect((await interact(page))?.aimedId).toBe(id);
  await page.keyboard.press("e");
}

/** Fecha o painel aberto (leitor/exame) com E, como a regra do jogo manda. */
async function closePanel(page: Page) {
  await expect.poll(async () => (await interact(page))?.panels ?? 0, { timeout: 30_000 }).toBeGreaterThan(0);
  await page.keyboard.press("e");
  await expect.poll(async () => (await interact(page))?.panels ?? 1, { timeout: 30_000 }).toBe(0);
}

const V = OBJETOS.verbs;

test("balcão: celular, carta (só depois do celular), livro com a API em erro, máquina e caneca", async ({ page }, testInfo) => {
  await page.route("**/api/ranking", (route) => route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "unavailable" }) }));
  const errors = await openAt(page, testInfo, "balcao");
  await use(page, "celular", V.celular);
  await expect.poll(async () => (await savedGame(page)).flags["antessala:celular"]).toBe(true);
  await expect(page.locator("[data-game-line]")).toContainText(BIBLIA.sms);
  await use(page, "carta", V.carta);
  await expect.poll(async () => (await interact(page))?.reader.id).toBe("carta");
  await closePanel(page);
  await use(page, "livro-visitas", V.livro);
  await expect.poll(async () => (await interact(page))?.reader.id).toBe("livro-visitas");
  await closePanel(page);
  await use(page, "maquina", V.maquina);
  await expect.poll(async () => (await savedGame(page)).flags["lido:diario"]).toBe(true);
  await use(page, "caneca", V.caneca);
  await closePanel(page);
  expect(errors).toEqual([]);
  // recarregar mantém: o celular continua pego
  await page.reload();
  await hydrated(page);
  await expect(page.locator("[data-game-loading]")).toHaveCount(0, { timeout: 60_000 });
  expect((await savedGame(page)).flags["antessala:celular"]).toBe(true);
  // a sala restaurada esconde o celular pego: não há mais o que mirar
  expect(await aimAt(page, "celular")).toBe(false);
});

test("cabideiro, leitor, relógio, gaveta e quadro", async ({ page }, testInfo) => {
  await openAt(page, testInfo, "cabideiro");
  await use(page, "chapeu", V.chapeu);
  await expect.poll(() => spoken(page)).toContain(BIBLIA.chapeu);
  await use(page, "casaco", V.casaco);
  await expect.poll(async () => (await savedGame(page)).items).toContain("cartao");
});

test("porta norte: o leitor pede o cartão; com ele, saldo e LED", async ({ page }, testInfo) => {
  await openAt(page, testInfo, "porta-norte", {}, ["cartao"]);
  await use(page, "leitor", V.leitor);
  await expect.poll(() => spoken(page)).toContain(BIBLIA.leitor);
});

test("relógio e quadro", async ({ page }, testInfo) => {
  await openAt(page, testInfo, "relogio");
  await use(page, "relogio", V.relogio);
  await expect.poll(() => spoken(page)).toContain("04:44");
});

test("quadro de cortiça abre o documento", async ({ page }, testInfo) => {
  await openAt(page, testInfo, "quadro");
  await use(page, "quadro", V.quadro);
  await expect.poll(async () => (await interact(page))?.reader.id).toBe("quadro");
  await closePanel(page);
});

test("atrás do balcão: a gaveta está trancada", async ({ page }, testInfo) => {
  await openAt(page, testInfo, "atras-balcao");
  await use(page, "gaveta", V.gaveta);
  await expect.poll(() => spoken(page)).toContain("Trancada");
});

test("sofá: shape (mapa), All Star, rádio e sentar", async ({ page }, testInfo) => {
  await openAt(page, testInfo, "sofa");
  await use(page, "allstar", V.allstar);
  await expect.poll(() => spoken(page)).toContain("cadarço");
  await use(page, "radio", V.radio);
  await expect.poll(async () => (await savedGame(page)).items).toContain("radio");
  await use(page, "shape", V.shape);
  await expect.poll(async () => (await savedGame(page)).items, { timeout: 30_000 }).toContain("mapa");
  await closePanel(page);
  const eyeBefore = await page.evaluate(() => (window as unknown as CriptaWindow).__cripta!.camera.position[1]);
  await use(page, "sofa", V.sofa);
  await expect.poll(() => page.evaluate(() => (window as unknown as CriptaWindow).__cripta!.camera.position[1]), { timeout: 30_000 }).toBeLessThan(eyeBefore - 0.2);
});

test("janela: regar sem regador só fala; com o regador, grava", async ({ page }, testInfo) => {
  await openAt(page, testInfo, "janela");
  await use(page, "muda", V.muda);
  await expect.poll(() => spoken(page)).toContain("regador está ao lado");
  await use(page, "regador", V.regador);
  await expect.poll(async () => (await savedGame(page)).items).toContain("regador");
  await use(page, "muda", V.muda);
  await expect.poll(async () => (await savedGame(page)).flags["antessala:regou"]).toBe(true);
});

test("vitrine e a placa que vira gravura parado diante dela", async ({ page }, testInfo) => {
  await openAt(page, testInfo, "vitrine");
  await use(page, "vitrine", V.vitrine);
  await expect.poll(() => spoken(page)).toContain("relíquia");
  expect(await aimAt(page, "placa")).toBe(true);
  await expect.poll(() => page.evaluate(() => (window as unknown as CriptaWindow).__cripta!.renderer.postMode), { timeout: 90_000 }).toBe(0);
  await page.keyboard.down("a");
  await expect.poll(() => page.evaluate(() => (window as unknown as CriptaWindow).__cripta!.renderer.postMode), { timeout: 30_000 }).toBe(1);
  await page.keyboard.up("a");
});

test("porta do Porão: trancada", async ({ page }, testInfo) => {
  await openAt(page, testInfo, "porta-porao");
  await use(page, "porta-porao", V.porao);
  await expect.poll(() => spoken(page)).toContain("Trancada");
});
