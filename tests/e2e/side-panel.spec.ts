import { expect, test } from "@playwright/test";

// El panel "Tu día" sólo se monta cuando cabe en el margen derecho sin mover
// el contenido principal: desde 1728 px de ancho de ventana.
const panel = (page: import("@playwright/test").Page) =>
  page.getByRole("complementary", { name: /^(Tu día|Your day)$/ });

test.describe("side panel", () => {
  test("appears at 1920 px beside the main content without moving it", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto("/");
    await expect(page.getByTestId("home")).toBeVisible();
    const narrow = (await page.getByTestId("home").boundingBox())!;

    await page.setViewportSize({ width: 1920, height: 1080 });
    await expect(panel(page)).toBeVisible();
    await expect(panel(page).getByTestId("side-panel-progress-ring")).toBeVisible();

    const home = (await page.getByTestId("home").boundingBox())!;
    const aside = (await panel(page).boundingBox())!;

    // El main sigue centrado en el mismo sitio relativo (no se desplaza para
    // hacer hueco) y con su ancho máximo; queda a la izquierda del panel,
    // separado y sin solaparse; el panel no se sale de la ventana.
    expect(home.width).toBeCloseTo(narrow.width, 0);
    const centered = (viewport: number, box: { x: number; width: number }) =>
      box.x + box.width / 2 - (64 + (viewport - 64) / 2);
    expect(centered(1920, home)).toBeCloseTo(centered(1440, narrow), 0);
    expect(aside.width).toBeCloseTo(320, 0);
    expect(aside.x).toBeGreaterThanOrEqual(home.x + home.width + 32);
    expect(aside.x + aside.width).toBeLessThanOrEqual(1920);

    // Sin scroll horizontal
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(overflow).toBe(false);
  });

  test("stays at the top while the page scrolls", async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 600 });
    await page.goto("/");
    await expect(panel(page)).toBeVisible();
    const before = (await panel(page).boundingBox())!;

    await page.mouse.move(800, 400);
    await page.mouse.wheel(0, 400);
    await page.waitForFunction(() => window.scrollY > 0).catch(() => {});
    const scrolled = await page.evaluate(() => window.scrollY);
    test.skip(scrolled === 0, "la página no es lo bastante alta para hacer scroll");

    const after = (await panel(page).boundingBox())!;
    // Arranca alineado con el contenido (24 px) y se queda ahí al hacer scroll
    expect(after.y).toBeCloseTo(before.y, 0);
  });

  test("does not appear at 1440 px", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await expect(page.getByTestId("home")).toBeVisible();
    await expect(panel(page)).toHaveCount(0);
  });

  test("does not appear on a phone", async ({ page }) => {
    await page.setViewportSize({ width: 412, height: 915 });
    await page.goto("/");
    await expect(page.getByTestId("home")).toBeVisible();
    await expect(panel(page)).toHaveCount(0);
  });

  test("does not appear on habits or about", async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto("/habits");
    await expect(page.getByTestId("habits-page")).toBeVisible();
    await expect(panel(page)).toHaveCount(0);

    await page.goto("/about");
    await expect(page.locator("main")).toBeVisible();
    await expect(panel(page)).toHaveCount(0);
  });

  test("a list shows its own panel at 1920 px, not at 1440 px", async ({ page }) => {
    const listPanel = page.getByRole("complementary", { name: /^(Esta lista|This list)$/ });
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto("/lists");
    await page.locator('a[href^="/categories/"]').first().click();
    await expect(page.getByTestId("category-page")).toBeVisible();
    await expect(listPanel).toBeVisible();
    await expect(panel(page)).toHaveCount(0);

    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(listPanel).toHaveCount(0);

    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto("/habits");
    await expect(page.getByTestId("habits-page")).toBeVisible();
    await expect(listPanel).toHaveCount(0);
  });
});
