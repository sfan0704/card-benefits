import { join } from "node:path";
import { devices, expect, test, type BrowserContext, type Page } from "@playwright/test";
import { expectAccessible } from "../e2e/accessibility.ts";

async function restrictedPage(context: BrowserContext, origin: string, errors: string[]) {
  await context.route("**/*", async (route) => {
    if (new URL(route.request().url()).origin === origin) {
      await route.continue();
    } else {
      errors.push("unexpected off-origin browser request");
      await route.abort();
    }
  });
  const page = await context.newPage();
  page.on("pageerror", () => errors.push("uncaught page exception"));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push("browser console error");
  });
  return page;
}

test.setTimeout(90_000);

async function signIn(page: Page, persona: "Alex" | "Blake") {
  await page.goto("/sign-in");
  await page.getByRole("button", { name: `Test as ${persona}` }).click();
  await expect(page).toHaveURL(/\/use-soon$/);
  await expect(page.getByRole("heading", { name: "You're caught up on active benefits." })).toBeVisible();
}

test("joins browser, server actions, Auth, RLS, export, and sign-out", async ({ browser, baseURL }) => {
  const errors: string[] = [];
  if (!baseURL) throw new Error("Expected an isolated loopback browser origin");
  const alexContext = await browser.newContext({ ...devices["Desktop Chrome"], baseURL, serviceWorkers: "block" });
  const alex = await restrictedPage(alexContext, baseURL, errors);
  await signIn(alex, "Alex");
  await expect(alex.getByText("Private account", { exact: true })).toBeVisible();

  await alex.goto("/cards");
  await expect(alex.getByRole("heading", { name: "No cards saved yet." })).toBeVisible();
  await alex.getByText("Add a card manually").click();
  await alex.getByLabel("Issuer").fill("American Express");
  await alex.getByLabel("Card product").fill("The Platinum Card");
  await alex.getByLabel(/Nickname/).fill("Alex Platinum");
  await alex.getByLabel(/Opened on/).fill("2026-08-01");
  await alex.getByRole("button", { name: "Save private card" }).click();

  await expect(alex).toHaveURL(/\/cards\/[0-9a-f-]+\?created=true$/);
  await expect(alex.getByRole("heading", { level: 1, name: "The Platinum Card" })).toBeVisible();
  await expect(alex.getByText(/private card was saved/i)).toBeVisible();
  await alex.getByRole("button", { name: "Confirm The Platinum Card" }).click();
  await expect(alex).toHaveURL(/\?catalog=confirmed$/);
  await expect(alex.getByText(/Product confirmed/)).toBeVisible();

  await alex.goto("/use-soon");
  const reportedRemainder = alex.getByRole("region", { name: "Reported benefit remainder" });
  await expect(reportedRemainder.getByText("Remaining based on current reports")).toBeVisible();
  await expect(reportedRemainder.getByText("No current totals")).toBeVisible();
  await expect(alex.getByRole("heading", { name: "Act with context" })).toBeVisible();
  await expect(alex.getByText(/Alex Platinum · American Express/).first()).toBeVisible();
  await expect(alex.getByText(/^Use by /)).toHaveCount(0);
  await expect(alex.getByRole("button", { name: "Still correct" })).toHaveCount(0);
  await expectAccessible(alex);

  await alex.goto("/best-card?category=prepaid_amex_travel_hotels&pointValue=0.01&capStatus=unknown");
  await expect(alex.getByRole("heading", { level: 2, name: "Alex Platinum" }).first()).toBeVisible();
  await expect(alex.getByText("5 points / $1").first()).toBeVisible();
  await expect(alex.getByText(/No purchase or merchant is collected/)).toBeVisible();

  const blakeContext = await browser.newContext({ ...devices["Pixel 7"], baseURL, serviceWorkers: "block" });
  const blake = await restrictedPage(blakeContext, baseURL, errors);
  await signIn(blake, "Blake");
  await expect(blake.getByRole("navigation", { name: "Mobile navigation" })).toBeVisible();
  await blake.goto("/cards");
  await expect(blake.getByRole("heading", { name: "No cards saved yet." })).toBeVisible();
  await expect(blake.getByText("The Platinum Card")).toHaveCount(0);
  await blake.goto("/best-card?category=prepaid_amex_travel_hotels&pointValue=0.01&capStatus=unknown");
  await expect(blake.getByRole("heading", { level: 2, name: "Alex Platinum" })).toHaveCount(0);
  await expect(blake.getByText(/Add and catalog-match a supported card/)).toBeVisible();

  await alex.goto("/cards");
  await blake.goto("/cards");
  await expectAccessible(alex);
  await expectAccessible(blake);
  const evidence = process.env.CARD_REVIEW_EVIDENCE;
  await expect(alex.getByRole("button", { name: "Sign out" })).toBeVisible();
  await expect(blake.getByRole("button", { name: "Sign out" })).toBeVisible();
  if (evidence) {
    await expect(alex.getByRole("button", { name: /Next.js Dev Tools/i })).toHaveCount(0);
    await expect(blake.getByRole("button", { name: /Next.js Dev Tools/i })).toHaveCount(0);
    await blake.getByRole("navigation", { name: "Mobile navigation" })
      .getByRole("link", { name: "Soon" }).click({ trial: true });
    await alex.goto("/use-soon");
    await blake.goto("/use-soon");
    await expect(reportedRemainder.getByText("No current totals")).toBeVisible();
    await expect(blake.getByText(/Alex Platinum · American Express/)).toHaveCount(0);
    await alex.screenshot({ path: join(evidence, "desktop.png"), animations: "disabled" });
    await blake.screenshot({ path: join(evidence, "phone.png"), animations: "disabled" });
    await alex.goto("/cards");
    await blake.goto("/cards");
  }

  await blake.getByRole("button", { name: "Sign out" }).click();
  await expect(blake).toHaveURL(/\/sign-in\?signed_out=true$/);
  await blake.goto("/cards");
  await expect(blake).toHaveURL(/\/sign-in$/);
  await alex.reload();
  await expect(alex.getByRole("heading", { name: "The Platinum Card" })).toBeVisible();

  const exportResponse = await alexContext.request.get("/settings/export");
  expect(exportResponse.status()).toBe(200);
  expect(exportResponse.headers()["content-type"]).toContain("application/json");
  const exportText = await exportResponse.text();
  expect(exportText).toContain("The Platinum Card");
  for (const prohibited of ["card_number", "last_four", "cvv", "issuer_password", "transaction_id", "merchant", "balance"]) {
    expect(exportText).not.toContain(prohibited);
  }

  await alex.goto("/settings");
  await alex.getByLabel(/type DELETE/i).fill("DELETE");
  await alex.getByRole("button", { name: "Request account deletion" }).click();
  await expect(alex).toHaveURL(/\/settings\?deletion=requested$/);
  await expect(alex.getByText(/Deletion request received/)).toBeVisible();

  await alex.getByRole("button", { name: "Sign out" }).click();
  await expect(alex).toHaveURL(/\/sign-in\?signed_out=true$/);
  await alex.goto("/cards");
  await expect(alex).toHaveURL(/\/sign-in$/);

  expect(errors).toEqual([]);
  await alexContext.close();
  await blakeContext.close();
});
