import { test, expect } from "@playwright/test";

const ROUTES = [
  "/",
  "/experience",
  "/projects",
  "/collaborations",
  "/open-source",
  "/open-source/rtems",
  "/skills",
  "/designs",
  "/education",
  "/test-scores",
  "/extracurricular",
  "/wins",
  "/likes",
  "/resume",
  "/contact",
];

for (const theme of ["retro", "vim", "space"] as const) {
  for (const path of ROUTES) {
    test(`${theme} ${path} renders`, async ({ page }) => {
      await page.addInitScript((t) => {
        try {
          localStorage.setItem("theme", t as string);
        } catch {
          /* ignore */
        }
      }, theme);
      const res = await page.goto(path);
      expect(res?.status()).toBeLessThan(400);
      await expect(page.locator(".wordmark")).toContainText(/D3athSkulll/i, {
        timeout: 10_000,
      });
      await expect(page.locator(".banner-sub")).toContainText("Shivam");
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    });
  }
}

for (const theme of ["retro", "vim", "space"] as const) {
  test(`${theme} has its own blog button`, async ({ page }) => {
    await page.addInitScript((t) => localStorage.setItem("theme", t as string), theme);
    await page.goto("/");
    // the desktop one; the phone one sits beside the menu button
    await page.locator("aside a.t-blog").click();
    await expect(page).toHaveURL(/\/blog$/);
  });
}

for (const [device, width, height] of [["phone", 390, 844], ["desktop", 1280, 800]] as const) {
  test(`MENU opens the home screen on ${device}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    const home = page.getByRole("navigation", { name: "home screen" });
    // the site always opens on About, not on the home screen
    await expect(home).toHaveCount(0);
    const menu = page.locator("button.t-menu-title:visible, button.t-menu-button:visible");
    await menu.click();
    await expect(home).toBeVisible();
    await home.getByRole("link", { name: "Projects" }).click();
    await expect(page).toHaveURL(/\/projects$/);
    await expect(home).toHaveCount(0);
    // picking the page you are already on just closes it
    await menu.click();
    await home.getByRole("link", { name: "Projects" }).click();
    await expect(home).toHaveCount(0);
  });
}

for (const theme of ["retro", "vim", "space"] as const) {
test(`${theme} window buttons minimize, maximize and close`, async ({ page }) => {
  await page.addInitScript((t) => localStorage.setItem("theme", t as string), theme);
  await page.goto("/");
  const body = page.locator("[data-panelbody]");
  await page.getByRole("button", { name: "Minimize window" }).click();
  await expect(body).toBeHidden();
  await page.getByRole("button", { name: "Restore window" }).click();
  await expect(body).toBeVisible();
  await page.getByRole("button", { name: "Maximize window" }).click();
  await expect(page.locator(".t-window")).toHaveCSS("position", "fixed");
  await page.keyboard.press("Escape");
  await expect(page.locator(".t-window")).not.toHaveCSS("position", "fixed");
  await page.getByRole("button", { name: "Close window" }).click();
  await expect(body).toBeHidden();
  await page.locator(".t-reopen").click();
  await expect(body).toBeVisible();
});
}

test("blog entry offers projects and articles", async ({ page }) => {
  await page.goto("/blog");
  await expect(page.locator("a.b-choice")).toHaveCount(2);
  await page.locator("a.b-choice", { hasText: "Articles" }).click();
  await expect(page).toHaveURL(/\/blog\/articles$/);
  await page.getByPlaceholder("Search…").fill("nonsense-xyz");
  await expect(page.getByText("Nothing matches.")).toBeVisible();
});

test("project chapters, search and image viewer work", async ({ page }) => {
  await page.goto("/blog/projects/band-attention");
  await expect(page.locator(".b-side li").first()).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(page).toHaveURL(/band-attention\/the-landscape/);
  await page.keyboard.press("/");
  await page.getByPlaceholder("Search this project…").fill("blind spot");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/band-attention\/inside-simpletm.*#/);
  await page.locator(".b-prose img").first().click();
  await expect(page.locator(".b-viewer img")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".b-viewer")).toHaveCount(0);
});

test("LaTeX formulas are typeset", async ({ page }) => {
  await page.goto("/blog/projects/band-attention/inside-simpletm-following-the-tensor-shapes");
  await expect(page.locator(".b-prose .katex").first()).toBeVisible();
  await expect(page.locator(".b-prose .katex-error")).toHaveCount(0);
});

test("old post links redirect to the new section", async ({ page }) => {
  await page.goto("/blog/race-to-break");
  await expect(page).toHaveURL(/\/blog\/articles\/race-to-break$/);
  const diagram = page.locator(".b-fig").first();
  const img = page.locator(".b-prose img").first();
  await expect(img).toBeHidden(); // diagrams stay closed until asked for
  await diagram.click();
  await expect(diagram).toHaveAttribute("aria-expanded", "true");
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);
});

test("leaving the blog restores the portfolio theme", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "RETRO", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "retro");
  await page.goto("/blog/articles");
  await expect(page.locator("html")).toHaveAttribute("data-blog", /light|dark/);
  await page.getByRole("link", { name: "Portfolio" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "retro");
  await expect(page.locator("html")).not.toHaveAttribute("data-blog", /.*/);
});

test("resume opens on screen with working links", async ({ page }) => {
  await page.goto("/resume");
  await page.getByRole("button", { name: /SDE/ }).click();
  const viewer = page.getByRole("dialog");
  await expect(viewer.locator("[data-pdf-page] canvas")).toBeVisible();
  // the whole page fits at first, and the button enlarges it
  const paper = viewer.locator("[data-pdf-page]");
  const fitted = (await paper.boundingBox())!;
  expect(fitted.y + fitted.height).toBeLessThanOrEqual(page.viewportSize()!.height);
  await viewer.getByRole("button", { name: "Zoom in" }).click();
  await expect.poll(async () => (await paper.boundingBox())!.width).toBeGreaterThan(fitted.width * 1.3);
  const link = viewer.locator('[data-pdf-page] a[href="https://github.com/D3athSkulll"]');
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(viewer.getByRole("link", { name: "Download from GitHub" })).toHaveAttribute(
    "href",
    /github\.com\/.*Shivam_Resume_SDE\.pdf$/,
  );
  await page.keyboard.press("Escape");
  await expect(viewer).toHaveCount(0);
  await page.getByRole("button", { name: /Embedded/ }).click();
  await expect(viewer.locator("[data-pdf-page] canvas")).toBeVisible();
  await page.goBack();
  await expect(viewer).toHaveCount(0);
});

test("contact form explains a short message and sends a proper one", async ({ page }) => {
  let sent: Record<string, unknown> | undefined;
  await page.route("**/api/contact", (route) => {
    sent = route.request().postDataJSON();
    return route.fulfill({ status: 202, json: { status: "sent" } });
  });
  await page.goto("/contact");
  const form = page.locator("form");
  const message = form.locator("textarea");
  await form.locator('input[autocomplete="name"]').fill("Visitor");
  await form.locator('input[type="email"]').fill("visitor@example.org");
  await message.pressSequentially("popo");
  await form.getByRole("button").click();
  expect(await message.evaluate((el: HTMLTextAreaElement) => el.validity.tooShort)).toBe(true);
  expect(sent).toBeUndefined();
  await message.pressSequentially(" hello");
  await form.getByRole("button").click();
  await expect(form.getByText("MESSAGE SENT")).toBeVisible();
  expect(sent).toMatchObject({ message: "popo hello", website: "" });
  expect(sent!.elapsed).toBeGreaterThanOrEqual(2000);
});

test("contact form points out an email address that can't exist", async ({ page }) => {
  await page.route("**/api/contact", (route) => route.fulfill({ status: 422, json: { error: "x", field: "email" } }));
  await page.goto("/contact");
  const form = page.locator("form");
  await form.locator('input[autocomplete="name"]').fill("Visitor");
  await form.locator('input[type="email"]').fill("someone@gmial.com");
  await form.locator("textarea").fill("Hello there");
  await form.getByRole("button").click();
  await expect(form.getByText("DOES NOT EXIST")).toBeVisible();
  await expect(form.locator("textarea")).toHaveValue("Hello there"); // nothing typed is lost
});

test("open source lists contributions and opens a plain insight page", async ({ page }) => {
  await page.goto("/open-source");
  // organisations come first, and nothing else
  await expect(page.locator("main a[href^='/open-source/']")).toHaveCount(2);
  await expect(page.locator("article")).toHaveCount(0);
  await page.getByRole("link", { name: /^RTEMS/ }).click();
  await expect(page).toHaveURL(/\/open-source\/rtems$/);
  const move = page.locator("article", { hasText: "Move FatFs core" });
  // each card has one button; the numbers and links are on the insight page
  await expect(page.locator("article").first()).toBeVisible();
  for (const card of await page.locator("article").all()) {
    await expect(card.getByRole("link")).toHaveText(["View insights"]);
  }
  await move.getByRole("link", { name: "View insights" }).click();
  await expect(page).toHaveURL(/\/insights\/fatfs-move\.html$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Moving FatFs into contrib");
  await expect(page.locator(".facts").getByRole("link", { name: "#5433" })).toHaveAttribute("href", /work_items\/5433$/);
  await expect(page.locator(".facts").getByRole("link", { name: "!1071" })).toHaveAttribute("href", /merge_requests\/1071$/);
  await page.getByRole("link", { name: "All RTEMS contributions" }).first().click();
  await expect(page).toHaveURL(/\/open-source\/rtems$/);
  await page.getByRole("link", { name: "All organisations" }).click();
  await expect(page).toHaveURL(/\/open-source$/);
  await page.getByRole("link", { name: /^Rust and LLVM/ }).click();
  await expect(page.locator("article")).toHaveCount(1);
});

test("unknown route shows the 404 section", async ({ page }) => {
  await page.goto("/no-such-page");
  await expect(page.getByRole("heading", { name: /404/ })).toBeVisible();
});

test("theme switch persists across reload", async ({ page }) => {
  await page.goto("/");
  // vim is the default
  await expect(page.locator("html")).toHaveAttribute("data-theme", "vim");
  await page.getByRole("button", { name: "RETRO", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "retro");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "retro");
});
