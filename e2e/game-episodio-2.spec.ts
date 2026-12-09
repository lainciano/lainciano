import { expect, test, type Page } from "@playwright/test";
import { lightGame } from "./helpers/light";

// E7: o Episódio 2 de ponta a ponta, do cartão do fim do 1 ao cartão "noite 2 · 04:44", numa aba só (as trocas de
// camada reabrem o mundo do save). Os gestos já foram provados um a um em game-ala.spec.ts; aqui o caminho inteiro,
// na ordem da spec: a noite seguinte, a chegada, as rondas e o livro, a viagem à noite 3 e a janela, a mestra e a
// porta norte, os três maços (a dedução), a sacada, o bilhete, o relógio, o apagão. Quadro leve (helpers/light.ts).

type CriptaWindow = Window & {
  __cripta?: {
    place: string | null;
    aimAt(id: string): boolean;
    gameAct(a: unknown): void;
    renderer: { frames: number };
    save: { layer: string; night?: number; items: string[]; flags: Record<string, boolean> };
  };
};

test.describe.configure({ timeout: 900_000 });
test.skip(({ isMobile }) => isMobile, "teclado: desktop");

const s = (page: Page) =>
  page.evaluate(() => {
    const c = (window as unknown as CriptaWindow).__cripta;
    return c ? { frames: c.renderer.frames, place: c.place, layer: c.save.layer, night: c.save.night ?? 1, items: c.save.items, flags: c.save.flags } : null;
  });

async function ready(page: Page, layer: string, place: string) {
  await expect(page.locator("[data-game-loading]")).toHaveCount(0, { timeout: 120_000 });
  await expect.poll(() => s(page).then((c) => (c && c.frames > 3 ? c.layer : null)), { timeout: 120_000 }).toBe(layer);
  await expect.poll(() => s(page).then((c) => c?.place ?? null), { timeout: 60_000 }).toBe(place);
}
async function use(page: Page, id: string, verb: string) {
  await expect.poll(() => page.evaluate((i) => (window as unknown as CriptaWindow).__cripta?.aimAt(i) ?? false, id), { timeout: 20_000 }).toBe(true);
  await expect(page.locator("[data-game-prompt]")).toContainText(verb, { timeout: 40_000 });
  await page.keyboard.press("KeyE");
}
async function goTo(page: Page, name: string, place: string) {
  await page.keyboard.press("KeyL");
  await page.locator("[data-game-places]").getByRole("button", { name, exact: true }).click();
  await expect.poll(() => s(page).then((c) => c?.place ?? null), { timeout: 120_000 }).toBe(place);
}
const reader = (page: Page) => page.locator("[data-game-reader]");
async function closeReader(page: Page) {
  await page.keyboard.press("KeyE");
  await expect(reader(page)).toHaveCount(0, { timeout: 20_000 });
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

test("Episódio 2 inteiro: a noite seguinte, a chegada, rondas e livro, a viagem à noite 3, a porta norte, os maços, a sacada, o 12 e o apagão", async ({ page }, testInfo) => {
  await page.route("**/api/run", (route) =>
    route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ runId: "e2e", issuedAt: 0, token: "e2e" }) }));
  await page.addInitScript(() => {
    if (!localStorage.getItem("lainciano:som:v1")) localStorage.setItem("lainciano:som:v1", "off");
  });
  // o fim do Episódio 1: a mestra na mão, diante da porta norte
  await lightGame(page, testInfo, { layer: "hotel", place: "porta-norte", items: ["chave-mestra"], puzzles: { ep1: { master: true, trust: 3, clock: true, rain: true, name: "Lain" } } }, { once: true });
  await page.goto("/?jogo=1&debug=1");
  await ready(page, "hotel", "porta-norte");
  await use(page, "porta-norte", "tentar a porta");
  await expect(reader(page)).toContainText("noite 1", { timeout: 60_000 });
  await reader(page).getByRole("button", { name: "a noite seguinte" }).click();

  // noite 2: a chegada na varanda; a mão vazia; o nome lembrado pela casa
  await ready(page, "hotel", "varanda");
  expect((await s(page))?.night).toBe(2);
  expect((await s(page))?.items).toEqual([]);
  await expect.poll(async () => (await s(page))?.flags["chegada:vista"] ?? false, { timeout: 120_000 }).toBe(true);

  // a portaria: as rondas (a página da ala) e o livro (as linhas antigas com o nome dela); dali, lembrar a noite 3
  await goTo(page, "o balcão", "balcao");
  await use(page, "rondas", "ler o livro de rondas");
  await inClose(page, "KeyR");
  await expect(reader(page)).toContainText("trancado por dentro", { timeout: 30_000 });
  await closeReader(page);
  await leaveClose(page);
  await use(page, "livro", "livro de hóspedes");
  await inClose(page, "KeyE");
  await expect(reader(page)).toContainText("noite 3 · Lain · 12", { timeout: 30_000 });
  await reader(page).getByRole("button", { name: "lembrar a noite 3" }).click();

  // a noite 3: o 12 aberto; destravar a janela; de volta diante do livro
  await ready(page, "ala", "porta-12");
  await goTo(page, "o quarto 12", "quarto-12");
  await expect.poll(() => page.evaluate(() => (window as unknown as CriptaWindow).__cripta?.aimAt("trinco-12") ?? false), { timeout: 20_000 }).toBe(true);
  await expect(page.locator("[data-game-prompt]")).toContainText("destravar a janela", { timeout: 40_000 });
  await page.keyboard.down("KeyE");
  await page.waitForTimeout(2500);
  await page.keyboard.up("KeyE");
  await ready(page, "hotel", "balcao");
  expect((await s(page))?.flags["janela12:entreaberta"]).toBe(true);

  // a rotina: a mestra do Vigia (ele lembra), a porta norte, a ala
  await page.evaluate(() => (window as unknown as CriptaWindow).__cripta?.gameAct({ type: "take-master" }));
  await goTo(page, "a porta norte", "porta-norte");
  await use(page, "porta-norte", "tentar a porta");
  await use(page, "porta-norte", "entrar no saguão");
  await ready(page, "ala", "saguao-entrada");

  // os três maços fecham "todas as estadias são minhas"
  for (const n of ["9", "10", "11"]) {
    await goTo(page, `a cabeceira do ${n}`, `cabeceira-${n}`);
    await use(page, `maco-${n}`, "olhar o maço");
    await expect.poll(async () => (await s(page))?.flags[`ep2:maco${n}`] ?? false, { timeout: 30_000 }).toBe(true);
  }
  expect((await s(page))?.flags["deducao:hospedes"]).toBe(true);

  // pela sacada até o 12; o bilhete; o relógio; o apagão; o cartão
  await goTo(page, "o quarto 12", "quarto-12");
  await use(page, "bilhete-12", "ler o bilhete");
  await inClose(page, "KeyR");
  await expect(reader(page)).toContainText("Não deixe o relógio voltar.", { timeout: 30_000 });
  await closeReader(page);
  await leaveClose(page);
  await goTo(page, "a cabeceira do 12", "cabeceira-12");
  await use(page, "relogio-12", "olhar o relógio");
  await expect(reader(page)).toContainText("noite 2 · 04:44", { timeout: 60_000 });
  await reader(page).getByRole("button", { name: "continuar" }).click();
  await expect(page.locator("[data-game-line]")).toContainText("em breve", { timeout: 30_000 });
});
