import { expect, test, type Page } from "@playwright/test";
import { lightGame } from "./helpers/light";
import { fingerDown, fingerDrag } from "./helpers/touch";

/** `CRIPTA_BLOCKOUT=1` roda o fluxo inteiro em cinza (`&blockout=1`, V0.2.2): mesmos caminhos, caixas no lugar dos modelos. */
const BO = process.env.CRIPTA_BLOCKOUT === "1" ? "&blockout=1" : "";

// B18: puzzle opcional do relógio ponta a ponta (cadeado 0444 → gaveta → chave → corda → portinhola → relíquia) e a saída
// forçada. O que aparece nas rodas é lido da CENA (`__cripta.lock.visibleDigits()`), nunca do estado do puzzle. Desktop só
// com teclado (setas, E) e com arrasto; mobile (marco) por arrasto e segurar com o dedo (ponteiro grosso).

type Focus = { open: boolean; id: string | null; focused: string | null; moving: boolean };
type Interact = { aimedId: string | null; panels: number; mode: string; reader: { open: boolean; id: string | null } };
type CriptaWindow = Window & {
  __cripta?: {
    place: string | null;
    interact: Interact | null;
    focus: Focus | null;
    lock: { visibleDigits(): number[] | null };
    aimAt(id: string): boolean;
    rotationY(name: string): number | null;
    rotationZ(name: string): number | null;
    setCamera(p: { x: number; y: number; z: number; yaw: number; pitch: number }): void;
    renderer: { frames: number };
  };
};
type Save = { place: string | null; items: string[]; flags: Record<string, boolean>; relics: { id: string; clean: boolean }[]; puzzles: { antessalaClock?: { wheels: number[]; drawerOpen?: boolean; wound?: boolean; forced?: boolean; hints?: number } } };

test.describe.configure({ timeout: 300_000 });

const BENIGN = [/requestFullscreen/, /GL Driver Message/, /KHR_parallel_shader_compile/, /GPU stall/, /Failed to load resource/];
// Fotos só com CRIPTA_FOTOS=1; a pasta vem de CRIPTA_FOTOS_DIR (padrão: pasta de resultados do teste). Nunca um caminho fixo.
const PHOTOS = process.env.CRIPTA_FOTOS === "1";
const SHOTS = process.env.CRIPTA_FOTOS_DIR ?? "test-results/fotos-relogio";
const shot = async (page: Page, name: string) => {
  if (PHOTOS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
};
const SAVE = "lainciano:jogo:save:v1";

test.beforeEach(async ({ page }) => {
  await page.route("**/api/run", (route) => route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ runId: "e2e", issuedAt: 0, token: "e2e" }) }));
  await page.route("**/api/ranking", (route) => route.fulfill({ status: 503, contentType: "application/json", body: "{}" }));
  await page.addInitScript(() => {
    if (!localStorage.getItem("lainciano:som:v1")) localStorage.setItem("lainciano:som:v1", "off");
  });
});

const frames = (page: Page) => page.evaluate(() => (window as unknown as CriptaWindow).__cripta?.renderer.frames ?? 0);
const interact = (page: Page) => page.evaluate(() => (window as unknown as CriptaWindow).__cripta?.interact ?? null);
const focusState = (page: Page) => page.evaluate(() => (window as unknown as CriptaWindow).__cripta?.focus ?? null);
const digits = (page: Page) => page.evaluate(() => (window as unknown as CriptaWindow).__cripta?.lock.visibleDigits() ?? null);
const saved = (page: Page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? "{}") as Save, SAVE);
const rotY = (page: Page, n: string) => page.evaluate((name) => (window as unknown as CriptaWindow).__cripta?.rotationY(name) ?? null, n);
const rotZ = (page: Page, n: string) => page.evaluate((name) => (window as unknown as CriptaWindow).__cripta?.rotationZ(name) ?? null, n);

async function boot(page: Page, place: string) {
  await page.goto(`/?jogo=1&debug=1${BO}`);
  await page.waitForLoadState("networkidle");
  await expect(page.locator("[data-game-loading]")).toHaveCount(0, { timeout: 60_000 });
  await expect.poll(() => frames(page), { timeout: 30_000 }).toBeGreaterThan(3);
  await expect.poll(() => page.evaluate(() => (window as unknown as CriptaWindow).__cripta?.place), { timeout: 30_000 }).toBe(place);
}

/** Muda o lugar do save e recarrega. */
async function moveTo(page: Page, place: string) {
  await page.evaluate(
    ([k, p]) => {
      const s = JSON.parse(localStorage.getItem(k) ?? "{}");
      s.place = p;
      localStorage.setItem(k, JSON.stringify(s));
    },
    [SAVE, place] as const,
  );
  await page.reload();
  await boot(page, place);
}

async function aim(page: Page, id: string) {
  expect(await page.evaluate((i) => (window as unknown as CriptaWindow).__cripta?.aimAt(i) ?? false, id)).toBe(true);
  await expect.poll(async () => (await interact(page))?.aimedId, { timeout: 40_000 }).toBe(id);
}

async function stageCenter(page: Page) {
  const box = await page.locator("[data-game-stage]").boundingBox();
  if (!box) throw new Error("sem palco");
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, w: box.width, h: box.height };
}

/** Mira e age (toque rápido): E no desktop, toque no mobile. */
async function tapObject(page: Page, id: string, isMobile: boolean) {
  await aim(page, id);
  if (isMobile) {
    const c = await stageCenter(page);
    await page.touchscreen.tap(c.x, c.y);
  } else {
    await expect(page.locator("[data-game-prompt]")).toBeVisible({ timeout: 40_000 });
    await page.keyboard.press("e");
  }
}

/** Mira e segura até `done()` ser verdadeiro (E no desktop, o dedo no mobile). */
async function holdUntil(page: Page, id: string, isMobile: boolean, done: () => Promise<boolean>) {
  await aim(page, id);
  const c = await stageCenter(page);
  let lift: (() => Promise<void>) | null = null;
  if (isMobile) lift = await fingerDown(page, c.x, c.y);
  else await page.keyboard.down("e");
  try {
    await expect.poll(done, { timeout: 60_000 }).toBe(true);
  } finally {
    if (lift) await lift();
    else await page.keyboard.up("e");
  }
}

const seedClock = (extra: Record<string, unknown> = {}) => ({ place: "atras-balcao", flags: { "antessala:celular": true }, ...extra });
const wheels = (w: number[], more: Record<string, unknown> = {}) => ({ puzzles: { antessalaClock: { wheels: w, ...more } } });

/** Abre o painel do cadeado e espera a câmera chegar. */
async function openLock(page: Page, isMobile: boolean) {
  await tapObject(page, "cadeado", isMobile);
  await expect.poll(async () => (await interact(page))?.mode, { timeout: 30_000 }).toBe("focus");
  await expect.poll(async () => (await focusState(page))?.moving, { timeout: 30_000 }).toBe(false);
}

/** Pixels por metro no plano do cadeado (câmera a 24 cm): o meio FOV vertical é 39° em pé (controles R5), ~31° deitado. */
const lockScale = (c: { w: number; h: number }) => c.h / 2 / (0.24 * Math.tan(((c.w < c.h ? 39 : 31) * Math.PI) / 180));

/** O centro de cada roda na tela: o passo das rodas é 1,75 cm. */
async function wheelPoint(page: Page, i: number) {
  const c = await stageCenter(page);
  const pxPerM = lockScale(c);
  return { x: c.x + (i - 1.5) * 0.0175 * pxPerM, y: c.y + 0.02 * pxPerM };
}

/** Toca/clica na argola (dedo no mobile). */
async function pullShackle(page: Page, isMobile: boolean) {
  const c = await stageCenter(page);
  const y = c.y - 0.058 * lockScale(c);
  if (isMobile) await page.touchscreen.tap(c.x, y);
  else await page.mouse.click(c.x, y);
}

async function dragUp(page: Page, i: number, steps: number) {
  const p = await wheelPoint(page, i);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  // os primeiros ~9 px do arrasto são a folga do toque (TAP_SLOP): não contam como giro
  const total = steps * 26 + 14;
  for (let k = 1; k <= 8; k++) await page.mouse.move(p.x, p.y - (total * k) / 8);
  await page.mouse.up();
}

test("cadeado pelas teclas: 3 giros para cima a partir do 0 mostram 3; 0444 abre a gaveta", async ({ page, isMobile }, testInfo) => {
  test.skip(isMobile, "teclas: desktop");
  const errors: string[] = [];
  page.on("console", (m) => {
    if ((m.type() === "error" || m.type() === "warning") && !BENIGN.some((re) => re.test(m.text()))) errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  await lightGame(page, testInfo, seedClock(wheels([0, 0, 0, 0])), { once: true });
  await boot(page, "atras-balcao");
  await openLock(page, false);
  await expect.poll(() => digits(page), { timeout: 30_000 }).toEqual([0, 0, 0, 0]);
  // cada roda: 3 para cima → 3 (pega roda invertida ou deslocada)
  for (let i = 0; i < 4; i++) {
    expect((await focusState(page))?.focused).toBe(`roda-${i}`);
    for (let k = 0; k < 3; k++) await page.keyboard.press("ArrowUp");
    await expect.poll(async () => (await digits(page))?.[i], { timeout: 30_000 }).toBe(3);
    if (i < 3) await page.keyboard.press("ArrowRight");
  }
  expect(await digits(page)).toEqual([3, 3, 3, 3]);
  // de 3333 a 0444: roda 4 e 3 e 2 sobem 1; roda 1 desce 3
  for (const i of [3, 2, 1]) {
    await page.keyboard.press("ArrowUp");
    if (i > 1) await page.keyboard.press("ArrowLeft");
  }
  await page.keyboard.press("ArrowLeft");
  for (let k = 0; k < 3; k++) await page.keyboard.press("ArrowDown");
  await expect.poll(() => digits(page), { timeout: 30_000 }).toEqual([0, 4, 4, 4]);
  // fora das rodas a gaveta continua trancada; o cadeado de 0444 na tela, legível
  expect((await saved(page)).puzzles.antessalaClock?.drawerOpen).not.toBe(true);
  await page.waitForTimeout(500);
  await shot(page, `cadeado-0444-${testInfo.project.name}`);
  await page.keyboard.press("e");
  await expect.poll(async () => (await saved(page)).puzzles.antessalaClock?.drawerOpen, { timeout: 30_000 }).toBe(true);
  await expect.poll(async () => (await interact(page))?.mode, { timeout: 30_000 }).toBe("walk");
  expect(errors).toEqual([]);
});

test("cadeado: código errado não abre; ⌫ volta sem mudar nada", async ({ page, isMobile }, testInfo) => {
  test.skip(isMobile, "teclas: desktop");
  await lightGame(page, testInfo, seedClock(wheels([0, 4, 4, 3])), { once: true });
  await boot(page, "atras-balcao");
  await openLock(page, false);
  await page.keyboard.press("e");
  await expect.poll(() => page.locator("[data-game-line]").allTextContents().then((l) => l.join(" ")), { timeout: 20_000 }).toContain("Não cede");
  expect((await interact(page))?.mode).toBe("focus");
  expect((await saved(page)).puzzles.antessalaClock?.drawerOpen).not.toBe(true);
  await page.keyboard.press("Backspace");
  await expect.poll(async () => (await interact(page))?.mode, { timeout: 30_000 }).toBe("walk");
});

test("cadeado pelo arrasto: arrastar cada roda para cima 3 passos mostra 3 (de 0 a 3)", async ({ page, isMobile }, testInfo) => {
  await lightGame(page, testInfo, seedClock(wheels([0, 0, 0, 0])), { once: true });
  await boot(page, "atras-balcao");
  await openLock(page, isMobile);
  for (let i = 0; i < 4; i++) {
    await dragUp(page, i, 3);
    await expect.poll(async () => (await digits(page))?.[i], { timeout: 30_000 }).toBe(3);
  }
  expect(await digits(page)).toEqual([3, 3, 3, 3]);
  // de 3333 a 0444 arrastando: roda 0 para baixo 3, as outras para cima 1
  const p0 = await wheelPoint(page, 0);
  await page.mouse.move(p0.x, p0.y);
  await page.mouse.down();
  for (let k = 1; k <= 8; k++) await page.mouse.move(p0.x, p0.y + (82 * k) / 8);
  await page.mouse.up();
  for (let i = 1; i < 4; i++) await dragUp(page, i, 1);
  await expect.poll(() => digits(page), { timeout: 30_000 }).toEqual([0, 4, 4, 4]);
  // tocar na argola puxa: a gaveta abre
  await pullShackle(page, isMobile);
  await expect.poll(async () => (await saved(page)).puzzles.antessalaClock?.drawerOpen, { timeout: 30_000 }).toBe(true);
});

test("ponta a ponta: gaveta, chave, bilhete, corda, tique, portinhola, relíquia limpa; recarregar mantém", async ({ page, isMobile }, testInfo) => {
  const errors: string[] = [];
  page.on("console", (m) => {
    if ((m.type() === "error" || m.type() === "warning") && !BENIGN.some((re) => re.test(m.text()))) errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  await lightGame(page, testInfo, seedClock(wheels([0, 4, 4, 4])), { once: true });
  await boot(page, "atras-balcao");
  await openLock(page, isMobile);
  if (isMobile) await pullShackle(page, true);
  else await page.keyboard.press("e");
  await expect.poll(async () => (await saved(page)).puzzles.antessalaClock?.drawerOpen, { timeout: 30_000 }).toBe(true);
  await expect.poll(async () => (await interact(page))?.mode, { timeout: 30_000 }).toBe("walk");
  await page.waitForTimeout(1500);
  await shot(page, `gaveta-aberta-${testInfo.project.name}`);

  await tapObject(page, "bilhete-corda", isMobile);
  await expect.poll(async () => (await interact(page))?.reader.id, { timeout: 30_000 }).toBe("bilhete-corda");
  if (isMobile) await page.locator("[data-reader-close]").first().tap();
  else await page.keyboard.press("e");
  await expect.poll(async () => (await interact(page))?.panels ?? 1, { timeout: 30_000 }).toBe(0);
  await tapObject(page, "chave-corda", isMobile);
  await expect.poll(async () => (await saved(page)).items, { timeout: 30_000 }).toContain("chave-corda");

  // a corda é de segurar (1,4 s; no toque, o dedo parado no relógio)
  await moveTo(page, "relogio");
  expect(await rotZ(page, "relogio-pendulo")).toBe(0);
  expect(await rotY(page, "relogio-portinhola")).toBe(0);
  await holdUntil(page, "relogio", isMobile, async () => (await saved(page)).puzzles.antessalaClock?.wound === true);
  // tique: o pêndulo balança e a portinhola abre
  await expect.poll(async () => Math.abs((await rotY(page, "relogio-portinhola")) ?? 0), { timeout: 30_000 }).toBeGreaterThan(1.5);
  await expect.poll(async () => Math.abs((await rotZ(page, "relogio-pendulo")) ?? 0), { timeout: 30_000 }).toBeGreaterThan(0.01);
  await page.waitForTimeout(1200);
  // foto do compartimento aberto: de frente, na altura dele, a ~90 cm
  await page.evaluate(() => (window as unknown as CriptaWindow).__cripta?.setCamera({ x: -1.0, y: 1.5, z: -1.55, yaw: 0, pitch: -0.08 }));
  await page.waitForTimeout(1500);
  await shot(page, `portinhola-aberta-${testInfo.project.name}`);

  // recarregar depois da corda mantém o tique e a portinhola aberta
  await page.reload();
  await boot(page, "relogio");
  await expect.poll(async () => Math.abs((await rotY(page, "relogio-portinhola")) ?? 0), { timeout: 30_000 }).toBeGreaterThan(1.5);
  await expect.poll(async () => Math.abs((await rotZ(page, "relogio-pendulo")) ?? 0), { timeout: 30_000 }).toBeGreaterThan(0.01);

  // a relíquia: pega, exame, save.relics limpa
  await tapObject(page, "reliquia", isMobile);
  await expect.poll(async () => (await saved(page)).relics, { timeout: 30_000 }).toEqual([{ id: "memento-mori", clean: true, via: "puzzle" }]);
  await expect.poll(async () => (await interact(page))?.mode, { timeout: 30_000 }).toBe("examine");
  expect(errors).toEqual([]);
});

test("saída forçada: depois da 3ª pista, segurar no cadeado parte a gaveta e dá a relíquia trincada", async ({ page, isMobile }, testInfo) => {
  await lightGame(page, testInfo, seedClock(wheels([5, 1, 8, 2], { hints: 3 })), { once: true });
  await boot(page, "atras-balcao");
  await holdUntil(page, "gaveta", isMobile, async () => (await saved(page)).puzzles.antessalaClock?.forced === true);
  expect((await saved(page)).puzzles.antessalaClock?.drawerOpen).toBe(true);
  expect((await saved(page)).relics).toEqual([{ id: "memento-mori", clean: false, via: "forced" }]);
});

test("pistas do rádio (hintgap=2, depois de ver o relógio): as 3 chegam com a voz do rádio", async ({ page, isMobile }, testInfo) => {
  test.skip(isMobile, "escada: desktop");
  await lightGame(page, testInfo, seedClock({ place: "balcao" }), { once: true });
  await page.goto(`/?jogo=1&debug=1&hintgap=2${BO}`);
  await page.waitForLoadState("networkidle");
  await expect(page.locator("[data-game-loading]")).toHaveCount(0, { timeout: 60_000 });
  // o relógio é visível do balcão: a escada só corre depois que a pessoa o viu (aqui, olhando para ele)
  await page.evaluate(() => (window as unknown as CriptaWindow).__cripta?.aimAt("relogio"));
  await expect.poll(async () => (await saved(page)).flags["antessala:viu-relogio"], { timeout: 60_000 }).toBe(true);
  await expect.poll(async () => (await saved(page)).puzzles.antessalaClock?.hints ?? 0, { timeout: 180_000 }).toBe(3);
});

// V0.1: saída do painel de foco (R15 de controles) e pendências da B18.

test("toque: o cadeado tem saída visível (botão fechar ≥ 48 px) e por arrasto para baixo ≥ 80 px; tocar fora da peça não fecha", async ({ page, isMobile }, testInfo) => {
  test.skip(!isMobile, "toque: mobile");
  await lightGame(page, testInfo, seedClock(wheels([0, 0, 0, 0])), { once: true });
  await boot(page, "atras-balcao");

  // (a) botão "fechar"
  await openLock(page, true);
  expect((await focusState(page))?.open).toBe(true);
  const close = page.locator("[data-game-focus-close]");
  await expect(close).toBeVisible();
  const box = await close.boundingBox();
  expect(box?.width ?? 0).toBeGreaterThanOrEqual(48);
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(48);
  const vp = page.viewportSize();
  expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(vp?.height ?? 0);
  // tocar fora de qualquer peça NÃO fecha
  const c = await stageCenter(page);
  await page.touchscreen.tap(c.x, c.y * 0.25);
  await page.waitForTimeout(400);
  expect((await interact(page))?.mode).toBe("focus");
  await close.tap();
  await expect.poll(async () => (await interact(page))?.mode, { timeout: 30_000 }).toBe("walk");
  expect((await focusState(page))?.open).toBe(false);
  await expect(close).toHaveCount(0);

  // (b) arrasto para baixo de 120 px a partir de fora das peças
  await openLock(page, true);
  const x = c.x;
  const y0 = c.h * 0.2;
  await fingerDrag(page, x, y0, 120);
  await expect.poll(async () => (await interact(page))?.mode, { timeout: 30_000 }).toBe("walk");
  expect((await focusState(page))?.open).toBe(false);
});

test("desktop: sair do jogo com o cadeado aberto e reabrir volta a andar, foco fechado", async ({ page, isMobile }, testInfo) => {
  test.skip(isMobile, "teclado: desktop");
  await lightGame(page, testInfo, seedClock(wheels([0, 0, 0, 0])), { once: true });
  await boot(page, "atras-balcao");
  await openLock(page, false);
  // no desktop não há botão de fechar do foco
  await expect(page.locator("[data-game-focus-close]")).toHaveCount(0);
  await page.locator("[data-game-exit]").click();
  await expect(page.locator("[data-game-shell]")).toHaveCount(0, { timeout: 30_000 });
  await page.locator("body").press("/");
  const input = page.locator(".console-overlay input");
  await expect(input).toBeVisible();
  await input.fill("jogo");
  await input.press("Enter");
  await expect(page.locator("[data-game-loading]")).toHaveCount(0, { timeout: 60_000 });
  await expect.poll(() => frames(page), { timeout: 30_000 }).toBeGreaterThan(3);
  await expect.poll(async () => (await interact(page))?.mode, { timeout: 30_000 }).toBe("walk");
  expect((await focusState(page))?.open).toBe(false);
});

test("desktop: abrir e fechar o cadeado 3× não cria programa novo (nem ao abrir o foco)", async ({ page, isMobile }, testInfo) => {
  test.skip(isMobile, "teclado: desktop");
  await lightGame(page, testInfo, seedClock(wheels([0, 0, 0, 0])), { once: true });
  await boot(page, "atras-balcao");
  const programs = () => page.evaluate(() => (window as unknown as { __cripta: { renderer: { programs: number } } }).__cripta.renderer.programs);
  const settle = async () => {
    const f = await frames(page);
    await expect.poll(() => frames(page), { timeout: 30_000 }).toBeGreaterThan(f + 3);
  };
  await settle();
  const before = await programs();
  await openLock(page, false);
  await settle();
  const afterFirst = await programs();
  expect(afterFirst, "abrir o foco não compila variante nova").toBe(before);
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press("Backspace");
    await expect.poll(async () => (await interact(page))?.mode, { timeout: 30_000 }).toBe("walk");
    await settle();
    if (i < 2) await openLock(page, false);
    await settle();
    expect(await programs(), `ciclo ${i + 1}`).toBe(afterFirst);
  }
});
