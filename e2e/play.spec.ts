import { expect, test, type Page } from "@playwright/test";

// Any error on the page fails the test - and says what it was. So does a
// reload mid-game (it'd drop you out of Play): the page loads once.
const pageErrors = new WeakMap<Page, string[]>();
test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  pageErrors.set(page, errors);
  page.on("pageerror", (e) => errors.push(`${e.message}\n${e.stack ?? ""}`));
  page.on("console", (m) => m.type() === "error" && !/vibrate|favicon/i.test(m.text()) && errors.push(m.text()));
  let loads = 0;
  page.on("load", () => ++loads > 1 && errors.push(`the page reloaded (${page.url()})`));
});
test.afterEach(async ({ page }) => {
  expect(pageErrors.get(page), "errors on the page").toEqual([]);
});

// Play, tapped through as a player would: real clicks on the buttons, found
// by what they say. Each step checks the tap did what it should - so a
// button that's there but does nothing fails here, not on someone's phone.

// The Play tab, its Full game (the start screen), then one of its items.
async function openApp(page: Page, item: string) {
  await page.goto("./");
  // (A tap in the first moment after load can go unheeded: tapped again till it takes.)
  const tab = page.getByRole("button", { name: "Play", exact: true });
  await expect(async () => {
    await tab.click();
    await expect(tab).toHaveAttribute("aria-pressed", "true", { timeout: 1000 });
  }).toPass();
  await page.locator("button", { hasText: "Full game" }).first().click();
  await page.locator(".ph-item", { hasText: item }).click();
}

const gameMenu = (page: Page) => page.getByRole("button", { name: "Game menu" });

// The table's tiles are drawn by WebGL, on a canvas: what's on it is read
// from what the table was told to draw - the dev build keeps it on the page
// (window.__glView: play3d/TableGL.tsx; its type, GLTableView, in
// play3d/types.ts - just the parts looked at here).
type GLView = {
  mine: { tiles: { drawn: boolean; enabled: boolean; selected: boolean }[] };
  ponds: { bottom: { tiles: unknown[] } };
  piles: { bottom?: { slots: unknown[] } } | null;
};
const table = (page: Page) =>
  page.evaluate(() => {
    const view = (globalThis as unknown as { __glView?: GLView }).__glView;
    const mine = view?.mine.tiles ?? [];
    return {
      // Your 換牌 pile: its tiles (a place empties as its tile's taken).
      pile: view?.piles?.bottom?.slots.filter((s) => s !== null).length ?? 0,
      // Your pond: the tiles you've thrown.
      pond: view?.ponds.bottom.tiles.length ?? 0,
      // Your turn, a tile drawn: it's set apart at the right, and your tiles take a tap.
      drawn: mine.some((t) => t.drawn) && mine.some((t) => t.enabled),
    };
  });

// Your drawn tile thrown: a tap aimed at its place (the right end of your
// row), then a second, as a player would - the tile lifts between them.
async function tapDrawn(page: Page) {
  const hand = page.locator(".play-hand.is-gl");
  let row = { x: 0, y: 0, width: 0, height: 0 };
  const at = () => ({ x: row.x + row.width - row.height * 0.3, y: row.y + row.height * 0.55 });
  // (Tapped again till it takes: a tap while the deal's dice still roll goes unheeded.)
  // (Your row measured each try: till the table's first drawn, its box is
  // empty - no size, at the screen's middle - and a tap aimed there lands on
  // a middle tile, at its very foot, once the row's laid out.)
  await expect(async () => {
    row = (await hand.boundingBox())!;
    expect(row.width, "your row laid out").toBeGreaterThan(row.height);
    await page.mouse.click(at().x, at().y);
    await expect(page.getByText("Tap again to discard")).toBeVisible({ timeout: 1000 });
    // (The drawn tile picked - not another.)
    expect(await page.evaluate(() => (globalThis as unknown as { __glView?: GLView }).__glView?.mine.tiles.some((t) => t.drawn && t.selected))).toBe(true);
  }).toPass({ timeout: 20_000 });
  await page.mouse.click(at().x, at().y - row.height * 0.1);
}

// 換牌 through to its end: 放牌 your picked tiles each round, 攞牌 (an even
// blind take) on your turn - each tap checked to have landed.
async function playSwap(page: Page) {
  const give = page.getByRole("button", { name: /^Give these \d+$/ });
  const take = page.getByRole("button", { name: /^Take \d+ evenly, blind$/ });
  await expect(give).toBeVisible({ timeout: 60_000 });
  let gave = 0;
  let took = 0;
  let quiet = 0;
  const until = Date.now() + 150_000;
  while (Date.now() < until) {
    if ((await give.isVisible()) && (await give.isEnabled())) {
      const n = Number((await give.getAttribute("aria-label"))!.match(/\d+/)![0]);
      await give.click();
      // Given: your pile is laid out, and the button's gone.
      await expect.poll(async () => (await table(page)).pile, { message: "放牌 should lay your tiles out", timeout: 5_000 }).toBe(n);
      await expect(give).toBeHidden({ timeout: 5_000 });
      gave++;
    } else if ((await take.isVisible()) && (await take.isEnabled())) {
      await take.click();
      await expect(take, "攞牌 should take").toBeHidden({ timeout: 5_000 });
      took++;
    } else if ((await table(page)).drawn) {
      break; // the swap's over: someone's turn (yours, here)
    } else if (gave > 0 && (await page.locator(".play-swap-bar").count()) === 0) {
      // The bar gone - and staying gone (between rounds the piles go a moment).
      if (++quiet >= 12) break;
      await page.waitForTimeout(150);
      continue;
    }
    quiet = 0;
    await page.waitForTimeout(150);
  }
  expect(gave, "gave at least once").toBeGreaterThan(0);
  expect(took, "took at least once").toBeGreaterThan(0);
  await expect(page.locator(".play-swap-bar")).toHaveCount(0);
}

// Wait for your turn (passing on any call offered), then throw the drawn
// tile: tap it, tap again - and see it land in your pond.
async function discardOnce(page: Page) {
  const pass = page.locator(".play-call", { hasText: /^過$/ });
  const until = Date.now() + 120_000;
  while (!(await table(page)).drawn) {
    if (Date.now() > until) throw new Error("your turn never came");
    if (await pass.isVisible()) await pass.click();
    await page.waitForTimeout(150);
  }
  const before = (await table(page)).pond;
  await tapDrawn(page);
  await expect.poll(async () => (await table(page)).pond, { message: "the second tap should throw the tile", timeout: 5_000 }).toBe(before + 1);
}

// 自動 on and off, from the button.
async function autoplayToggles(page: Page) {
  const auto = page.getByRole("button", { name: "自動 Autoplay" });
  await auto.click();
  await expect(auto).toHaveAttribute("aria-pressed", "true");
  await auto.click();
  await expect(auto).toHaveAttribute("aria-pressed", "false");
}

test("single player: the setup page, the menu, 記牌器, 換牌's give and take, a discard, 自動", async ({ page }) => {
  await openApp(page, "New game");
  // A new game's rules first (開局): 換牌 on for 東圈, then Start.
  await expect(page.getByRole("dialog", { name: "New game" })).toBeVisible();
  await page.locator(".play-setup .play-menu-link", { hasText: "換牌" }).click();
  const east = page.locator(".play-swap-winds button", { hasText: "東" });
  if (!(await east.evaluate((b) => b.classList.contains("toggle-on")))) await east.click();
  await page.locator(".play-swap-confirm").click();
  await page.locator(".play-setup-start").click();
  await expect(page.getByRole("dialog", { name: "New game" })).toBeHidden();
  await expect(page.locator("canvas.play-gl")).toBeVisible({ timeout: 30_000 });

  // The menu opens and closes; 記牌器 opens and closes.
  await gameMenu(page).click();
  await expect(page.locator(".play-menu")).toBeVisible();
  await gameMenu(page).click();
  await expect(page.locator(".play-menu")).toBeHidden();
  await page.getByRole("button", { name: "Tile tracker" }).click();
  const tracker = page.getByRole("dialog", { name: "Tile tracker" });
  await expect(tracker).toBeVisible();
  await tracker.getByRole("button", { name: "Close" }).click();
  await expect(tracker).toBeHidden();

  await playSwap(page);
  await discardOnce(page);
  await autoplayToggles(page);
});

test("online: a table with bots - 換牌's give and take, a discard, 自動", async ({ page }) => {
  await openApp(page, "Play online");
  await page.getByPlaceholder("Your name").fill("Tester");
  await page.getByRole("button", { name: /New table/ }).click();
  await expect(page.locator(".ot-rules")).toBeVisible({ timeout: 30_000 });

  // A bot in each empty seat, picked from the seat's sheet.
  const emptySeats = () => page.getByRole("button", { name: /^Bot in seat/ }).filter({ hasText: "+ Bot" });
  for (let i = 0; i < 3; i++) {
    await emptySeats().first().click();
    await page.locator(".ot-bot-choice").filter({ has: page.locator("strong", { hasText: "Casual" }) }).click();
    await expect(emptySeats()).toHaveCount(2 - i);
  }
  const setting = (label: string, seg: string) => page.locator(".ot-rules > *", { hasText: label }).getByRole("button", { name: seg, exact: true }).click();
  await setting("Turn timer", "Off");
  await setting("換牌 Swap tiles", "Usual");
  await setting("Rounds that swap", "東圈");
  await setting("Bot speed", "Fast");
  await page.getByRole("button", { name: /Start the game/ }).click();
  await expect(page.locator("canvas.play-gl")).toBeVisible({ timeout: 30_000 });

  await playSwap(page);
  await discardOnce(page);
  await autoplayToggles(page);
});

// A tap on the canvas checked by the game itself - the one this phone saves
// after it - rather than by what the table was told to draw.
test("the saved game: a discard by tapping the canvas, 自動", async ({ page }) => {
  await openApp(page, "New game");
  await page.locator(".play-setup-start").click();
  await expect(page.locator("canvas.play-gl")).toBeVisible({ timeout: 30_000 });
  const saved = () =>
    page.evaluate(() => {
      const g = JSON.parse(localStorage.getItem("mjwaits.play") ?? "{}").game;
      return { mine: g?.phase?.kind === "turn" && g.phase.seat === 0 && !!g.phase.drawn, thrown: g?.players?.[0]?.discards?.length ?? 0 };
    });
  const pass = page.locator(".play-call", { hasText: /^過$/ });
  const until = Date.now() + 120_000;
  while (!(await saved()).mine) {
    if (Date.now() > until) throw new Error("your turn never came");
    if (await pass.isVisible()) await pass.click();
    await page.waitForTimeout(150);
  }
  const before = (await saved()).thrown;
  await tapDrawn(page);
  await expect.poll(async () => (await saved()).thrown, { message: "the second tap should throw the tile", timeout: 5_000 }).toBe(before + 1);
  await autoplayToggles(page);
});
