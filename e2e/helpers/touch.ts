import type { Locator, Page } from "@playwright/test";

/** Dedo de verdade (CDP: eventos de toque do navegador): pousa no topo do painel e desce `dy` px. */
export async function swipeDown(page: Page, panel: Locator, dy = 120) {
  const box = await panel.boundingBox();
  if (!box) throw new Error("painel sem caixa");
  const x = box.x + box.width / 2;
  const y = box.y + Math.min(12, box.height / 2);
  const cdp = await page.context().newCDPSession(page);
  const send = (type: "touchStart" | "touchMove" | "touchEnd", at: number | null) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: at === null ? [] : [{ x, y: at, id: 0 }] });
  await send("touchStart", y);
  for (let k = 1; k <= 6; k++) await send("touchMove", y + (dy * k) / 6);
  await send("touchEnd", null);
  await cdp.detach();
}

/** O botão tem ao menos 48×48 px e cabe inteiro na tela. */
export async function bigEnough(page: Page, button: Locator) {
  const box = await button.boundingBox();
  const vp = page.viewportSize();
  if (!box || !vp) return false;
  return box.width >= 47.9 && box.height >= 47.9 && box.x >= 0 && box.y >= 0 && box.x + box.width <= vp.width + 0.5 && box.y + box.height <= vp.height + 0.5;
}
