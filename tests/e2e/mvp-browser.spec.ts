import { expect, test } from "@playwright/test";

const primaryRoutes = [
  { path: "/use-soon", heading: "Four things deserve your attention." },
  { path: "/cards", heading: "Your cards, without the account numbers." },
  { path: "/best-card", heading: "Choose a category—not a purchase." },
  { path: "/reminders", heading: "A nudge before value disappears." },
  { path: "/settings", heading: "Know what this tool knows." },
] as const;

test("renders every primary MVP route without horizontal overflow", async ({ page }, testInfo) => {
  for (const route of primaryRoutes) {
    await page.goto(route.path);
    await expect(page.getByRole("heading", { level: 1, name: route.heading })).toBeVisible();
    await expect(page.locator("main")).toHaveCount(1);

    const dimensions = await page.evaluate(() => ({
      viewport: window.innerWidth,
      document: document.documentElement.scrollWidth,
      body: document.body.scrollWidth,
    }));
    expect(dimensions.document, `${route.path} document overflow in ${testInfo.project.name}`)
      .toBeLessThanOrEqual(dimensions.viewport + 1);
    expect(dimensions.body, `${route.path} body overflow in ${testInfo.project.name}`)
      .toBeLessThanOrEqual(dimensions.viewport + 1);
  }

  const desktopNavigation = page.getByRole("navigation", { name: "Primary navigation" });
  const mobileNavigation = page.getByRole("navigation", { name: "Mobile navigation" });
  if (testInfo.project.name === "mobile-chrome") {
    await expect(desktopNavigation).toBeHidden();
    await expect(mobileNavigation).toBeVisible();
  } else {
    await expect(desktopNavigation).toBeVisible();
    await expect(mobileNavigation).toBeHidden();
  }
});

test("shows the manual portfolio and keeps unknown distinct from unused", async ({ page }) => {
  await page.goto("/cards");
  await expect(page.getByText("3 active cards")).toBeVisible();
  await expect(page.getByRole("button", { name: "Connect issuer — unavailable" })).toBeDisabled();

  await page.getByRole("link", { name: "View Premium Travel" }).click();
  await expect(page).toHaveURL(/\/cards\/example-premium-travel$/);
  await expect(page.getByRole("heading", { level: 1, name: "Premium Travel" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Digital entertainment credit" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Airline incidentals credit" })).toBeVisible();
  await expect(page.getByText("Usage not reported")).toBeVisible();
  await expect(page.getByText("Remaining amount unknown")).toBeVisible();
  await expect(page.getByText("Unknown", { exact: true })).toBeVisible();
});

test("enforces visible privacy and local-only safety boundaries", async ({ page }) => {
  const response = await page.goto("/privacy");
  expect(response).not.toBeNull();
  expect(response?.headers()["x-frame-options"]).toBe("DENY");
  expect(response?.headers()["referrer-policy"]).toBe("no-referrer");

  await expect(page.getByRole("heading", { level: 1, name: "Your card benefits, without your financial account history." })).toBeVisible();
  await expect(page.getByRole("heading", { name: "What it does not keep" })).toBeVisible();
  await expect(page.getByText(/Card numbers, masked card digits, security codes/)).toBeVisible();
  await expect(page.getByText(/Purchases, merchants, receipts, transactions/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Connections are not enabled" })).toBeVisible();

  await page.goto("/settings");
  await expect(page.getByText("Purchase history", { exact: true })).toBeVisible();
  await expect(page.getByText("Never stored", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Connect issuer — unavailable" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Export available when hosted" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Deletion available when hosted" })).toBeDisabled();
});
