import { expect, test, type Page } from "@playwright/test";
import { pinBaselineFov } from "./helpers/light";

// T8 (T4: o PSX saiu, as fotos da sala e o teste de nado de textura foram com ele): fotos da sala cinza (`?debug=1&shot=cinza-entrada`: jogador no lugar `entrada`, tempo do pós preso) em
// 1280×800. A referência é gerada na primeira execução; a ACEITAÇÃO visual é do dono (como no Ruling 2).

type Pose = { x: number; y: number; z: number; yaw: number; pitch: number };
type CriptaWindow = Window & {
  __cripta?: {
    place: string | null;
    renderer: { frames: number; frameErrors: number; render: { triangles: number } };
    setCamera(p: Pose): void;
    setShadow(o: { light?: "main" | "flash"; normalBias?: number; bias?: number; near?: number }): { normalBias: number; bias: number; near: number } | null;
    setVisible(id: string, visible: boolean): void;
    hands(visible: boolean): void;
    handsDebug(o: { still?: boolean; view?: { hand: "right" | "left"; angle: "front" | "left" | "right" | "top" } | null }): void;
  };
};

async function hydrated(page: Page) {
  await page.waitForLoadState("networkidle");
  await page.waitForFunction(() => {
    const main = document.querySelector("main");
    return !!main && Object.keys(main).some((key) => key.startsWith("__reactFiber"));
  });
}

const info = (page: Page) => page.evaluate(() => (window as unknown as CriptaWindow).__cripta?.renderer ?? null);
const HIDE_UI = "[data-game-exit] { visibility: hidden !important; }";

test.describe.configure({ mode: "serial", timeout: 150_000 });

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "fotos só na moldura de referência 1280×800");
  await page.route("**/api/run", (route) =>
    route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ runId: "e2e", issuedAt: 0, token: "e2e" }) }));
  await page.addInitScript(() => {
    if (!localStorage.getItem("lainciano:som:v1")) localStorage.setItem("lainciano:som:v1", "off");
  });
  await pinBaselineFov(page);
});

async function openShot(page: Page) {
  await page.goto("/?jogo=1&debug=1&shot=cinza-entrada");
  await hydrated(page);
  await expect(page.locator("[data-game-loading]")).toHaveCount(0, { timeout: 30_000 });
  await expect.poll(async () => (await info(page))?.frames ?? 0, { timeout: 20_000 }).toBeGreaterThan(3);
  await page.addStyleTag({ content: HIDE_UI });
}

async function nextFrames(page: Page) {
  const before = (await info(page))?.frames ?? 0;
  await expect.poll(async () => (await info(page))?.frames ?? 0).toBeGreaterThan(before + 2);
}

test("cinza-entrada: lugar entrada, tempo preso, sem erro de quadro", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  await openShot(page);
  await nextFrames(page);
  expect(await page.evaluate(() => (window as unknown as CriptaWindow).__cripta?.place)).toBe("entrada");
  const r = await info(page);
  expect(r?.frameErrors).toBe(0);
  // Orçamento do manifesto (40 mil triângulos) com folga: cena + sombras (duas luzes) + pós.
  expect(r?.render.triangles ?? Infinity).toBeLessThan(40_000 * 2);
  expect(errors).toEqual([]);
});

// Mãos (rodadas 4–5): fotos que discriminam a mão. Em estúdio (mão no meio da tela, ângulo fixo, `still`), a sala
// some (fundo liso neutro, sem névoa): mudar arte ou luz da sala não invalida a referência da mão. Recorte apertado
// na mão e na lanterna (caixa medida contra o mesmo quadro sem as mãos: frente 452–735 × 325–695; os lados
// passam disso só com a manga) e limiar de cor baixo (0,05).
const STUDIO_CLIP = { x: 370, y: 310, width: 540, height: 400 } as const;
for (const angle of ["front", "left", "right"] as const) {
  test(`mão direita em estúdio (${angle}): empunhadura de referência`, async ({ page }) => {
    await openShot(page);
    await page.evaluate((a) => (window as unknown as CriptaWindow).__cripta?.handsDebug({ still: true, view: { hand: "right", angle: a } }), angle);
    await nextFrames(page);
    await expect(page).toHaveScreenshot(`maos-direita-${angle}.png`, { clip: STUDIO_CLIP, threshold: 0.05, maxDiffPixelRatio: 0.002, animations: "disabled" });
  });
}

test("a mão aparece no quadro do jogo: com e sem mãos diferem bastante no canto de baixo à direita", async ({ page }, testInfo) => {
  await openShot(page);
  const withHands = await page.screenshot();
  await page.evaluate(() => (window as unknown as CriptaWindow).__cripta?.hands(false));
  await nextFrames(page);
  const without = await page.screenshot();
  await page.evaluate(() => (window as unknown as CriptaWindow).__cripta?.hands(true));
  await testInfo.attach("com-maos.png", { body: withHands, contentType: "image/png" });
  const changed = await page.evaluate(
    async ({ a, b, region }) => {
      const load = async (s: string) => {
        const img = new Image();
        img.src = `data:image/png;base64,${s}`;
        await img.decode();
        const c = document.createElement("canvas");
        c.width = img.width;
        c.height = img.height;
        const g = c.getContext("2d");
        if (!g) throw new Error("sem 2D");
        g.drawImage(img, 0, 0);
        return g.getImageData(region[0], region[1], region[2], region[3]).data;
      };
      const [pa, pb] = await Promise.all([load(a), load(b)]);
      let n = 0;
      for (let i = 0; i < pa.length; i += 4) if ((Math.abs(pa[i] - pb[i]) + Math.abs(pa[i + 1] - pb[i + 1]) + Math.abs(pa[i + 2] - pb[i + 2])) / 3 > 12) n += 1;
      return n;
    },
    { a: withHands.toString("base64"), b: without.toString("base64"), region: [780, 520, 500, 280] },
  );
  await testInfo.attach("com-sem-maos.json", { body: JSON.stringify({ changed }), contentType: "application/json" });
  // medido na T8 (rodada 5): 40 087 px; o limite é a metade disso (sem mãos dá 0; a mão encolher pela metade falha)
  expect(changed).toBeGreaterThan(HANDS_CHANGED / 2);
});

/** Pixels que mudam no canto de baixo à direita com e sem as mãos (medido na rodada 5 da T8). */
const HANDS_CHANGED = 40_087;
