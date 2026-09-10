import { expect, test, type Page } from "@playwright/test";

test.setTimeout(90_000);

async function signIn(page: Page, persona: "Alex" | "Blake") {
  await page.goto("/sign-in");
  await page.getByRole("button", { name: `Test as ${persona}` }).click();
  await expect(page).toHaveURL(/\/use-soon$/);
  await expect(page.getByText("Private account", { exact: true })).toBeVisible();
}

test("joins browser, server actions, Auth, RLS, export, and sign-out", async ({ browser }) => {
  const alexContext = await browser.newContext();
  const alex = await alexContext.newPage();
  await signIn(alex, "Alex");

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

  await alex.goto("/best-card?category=prepaid_amex_travel_hotels&pointValue=0.01&capStatus=unknown");
  await expect(alex.getByRole("heading", { level: 2, name: "Alex Platinum" }).first()).toBeVisible();
  await expect(alex.getByText("5 points / $1").first()).toBeVisible();
  await expect(alex.getByText(/No purchase or merchant is collected/)).toBeVisible();

  const blakeContext = await browser.newContext();
  const blake = await blakeContext.newPage();
  await signIn(blake, "Blake");
  await blake.goto("/cards");
  await expect(blake.getByRole("heading", { name: "No cards saved yet." })).toBeVisible();
  await expect(blake.getByText("The Platinum Card")).toHaveCount(0);
  await blake.goto("/best-card?category=prepaid_amex_travel_hotels&pointValue=0.01&capStatus=unknown");
  await expect(blake.getByRole("heading", { level: 2, name: "Alex Platinum" })).toHaveCount(0);
  await expect(blake.getByText(/Add and catalog-match a supported card/)).toBeVisible();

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

  await blake.goto("/cards");
  await expect(blake.getByRole("heading", { name: "No cards saved yet." })).toBeVisible();

  await blake.getByRole("button", { name: "Sign out" }).click();
  await expect(blake).toHaveURL(/\/sign-in\?signed_out=true$/);
  await blake.goto("/cards");
  await expect(blake).toHaveURL(/\/sign-in$/);

  await alexContext.close();
  await blakeContext.close();
});
