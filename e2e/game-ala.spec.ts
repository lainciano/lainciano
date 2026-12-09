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

/**
 * Leitura em close (06/12): o E do `use` leva a câmera ao papel; no close, `KeyR` abre a versão em texto e `KeyE` abre o
 * papel que tem o que fazer (o livro de hóspedes). `leaveClose` é o ⌫ que devolve o andar.
 */
const closeState = (page: Page) => page.evaluate(() => (window as unknown as { __cripta?: { focus: { open: boolean; moving: boolean } | null } }).__cripta?.focus ?? null);
async function inClose(page: Page, key: "KeyR" | "KeyE") {
  await expect.poll(async () => { const f = await closeState(page); return !!f && f.open && !f.moving; }, { timeout: 60_000 }).toBe(true);
  await page.keyboard.press(key);
}
async function leaveClose(page: Page) {
  await page.keyboard.press("Backspace");
  await expect.poll(async () => (await closeState(page))?.open ?? false, { timeout: 60_000 }).toBe(false);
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

const flags = (page: Page) => page.evaluate(() => (window as unknown as { __cripta: { save: { flags: Record<string, boolean> } } }).__cripta.save.flags);

test("dedução 1 (E4): as rondas da noite 2 têm a página da ala; os três maços fecham 'todas as estadias são minhas' e a arandela firma", async ({ page }, testInfo) => {
  await lightGame(page, testInfo, { layer: "hotel", place: "balcao", night: 2, flags: { "ep1:inicio": true, "chegada:vista": true, "ep2:livro": true } }, { once: true });
  await page.goto("/?jogo=1&debug=1");
  await ready(page, "hotel", "balcao");
  await use(page, "rondas", "ler o livro de rondas");
  await inClose(page, "KeyR");
  const reader = page.locator("[data-game-reader]");
  await expect(reader).toContainText("trancado por dentro", { timeout: 30_000 });
  await page.keyboard.press("KeyE");
  await expect(reader).toHaveCount(0, { timeout: 20_000 });
  await leaveClose(page);
  expect((await flags(page))["ep2:rondas"]).toBe(true);

  // a ala (debug): os maços de quarto em quarto
  await page.goto("/?jogo=1&debug=1&camada=ala");
  await ready(page, "ala", "saguao-entrada");
  for (const n of ["9", "10", "11"]) {
    await goTo(page, `a cabeceira do ${n}`, `cabeceira-${n}`);
    await use(page, `maco-${n}`, "olhar o maço");
    // (o último maço fecha a dedução: a legenda da arandela pode tomar o lugar da do maço)
    await expect.poll(async () => (await flags(page))[`ep2:maco${n}`] ?? false, { timeout: 30_000 }).toBe(true);
  }
  await expect.poll(async () => (await flags(page))["deducao:hospedes"] ?? false, { timeout: 30_000 }).toBe(true);
  await expect(page.locator("[data-game-line]")).toContainText("para de piscar", { timeout: 30_000 });
});

test("a viagem (E5) e o 12 (E6): lembrar a noite 3 no livro; lá, destravar a janela do 12; de volta, a sacada entra no 12; o bilhete, o relógio, o apagão e o cartão", async ({ page }, testInfo) => {
  await lightGame(page, testInfo, { layer: "hotel", place: "balcao", night: 2, items: ["chave-mestra"], flags: { "ep1:inicio": true, "chegada:vista": true } }, { once: true });
  await page.goto("/?jogo=1&debug=1");
  await ready(page, "hotel", "balcao");
  await use(page, "livro", "livro de hóspedes");
  await inClose(page, "KeyE");
  const reader = page.locator("[data-game-reader]");
  await expect(reader).toContainText("noite 3", { timeout: 30_000 });
  await reader.getByRole("button", { name: "lembrar a noite 3" }).click();

  // a noite 3: a porta do 12, a mão vazia, o 12 aberto
  await ready(page, "ala", "porta-12");
  const save = () => page.evaluate(() => (window as unknown as { __cripta: { save: { items: string[]; flags: Record<string, boolean> } } }).__cripta.save);
  expect((await save()).items).toEqual([]);
  await expect(page.locator("[data-game-line]")).toContainText("zumbido", { timeout: 30_000 });
  await goTo(page, "o quarto 12", "quarto-12");
  expect(await page.evaluate(() => (window as unknown as CriptaWindow).__cripta?.aimAt("trinco-12") ?? false)).toBe(true);
  await expect(page.locator("[data-game-prompt]")).toContainText("destravar a janela", { timeout: 40_000 });
  await page.keyboard.down("KeyE");
  await page.waitForTimeout(2500);
  await page.keyboard.up("KeyE");

  // de volta ao agora, diante do livro, com o que carregava; a janela entreaberta
  await ready(page, "hotel", "balcao");
  expect((await save()).items).toEqual(["chave-mestra"]);
  expect((await save()).flags["janela12:entreaberta"]).toBe(true);

  // a ala (debug) agora: pela sacada até o 12
  await page.goto("/?jogo=1&debug=1&camada=ala");
  await ready(page, "ala", "saguao-entrada");
  await goTo(page, "o quarto 12", "quarto-12");
  await use(page, "bilhete-12", "ler o bilhete");
  await inClose(page, "KeyR");
  await expect(reader).toContainText("Não deixe o relógio voltar.", { timeout: 30_000 });
  await page.keyboard.press("KeyE");
  await expect(reader).toHaveCount(0, { timeout: 20_000 });
  await leaveClose(page);
  await goTo(page, "a cabeceira do 12", "cabeceira-12");
  await use(page, "relogio-12", "olhar o relógio");
  await expect(page.locator("[data-game-line]")).toContainText("04:4", { timeout: 30_000 });
  await expect(reader).toContainText("noite 2 · 04:44", { timeout: 60_000 });
  expect((await save()).flags["ep2:fim"]).toBe(true);
});
