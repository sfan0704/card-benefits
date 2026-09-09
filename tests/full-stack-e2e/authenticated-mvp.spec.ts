import { expect, test, type Page } from "@playwright/test";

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
  await alex.getByLabel("Issuer").fill("CAR-44 Synthetic Bank");
  await alex.getByLabel("Card product").fill("CAR-44 Synthetic Rewards");
  await alex.getByLabel(/Nickname/).fill("Alex test card");
  await alex.getByLabel(/Opened on/).fill("2026-08-01");
  await alex.getByRole("button", { name: "Save private card" }).click();

  await expect(alex).toHaveURL(/\/cards\/[0-9a-f-]+\?created=true$/);
  await expect(alex.getByRole("heading", { level: 1, name: "CAR-44 Synthetic Rewards" })).toBeVisible();
  await expect(alex.getByText(/private card was saved/i)).toBeVisible();

  const blakeContext = await browser.newContext();
  const blake = await blakeContext.newPage();
  await signIn(blake, "Blake");
  await blake.goto("/cards");
  await expect(blake.getByRole("heading", { name: "No cards saved yet." })).toBeVisible();
  await expect(blake.getByText("CAR-44 Synthetic Rewards")).toHaveCount(0);

  const exportResponse = await alexContext.request.get("/settings/export");
  expect(exportResponse.status()).toBe(200);
  expect(exportResponse.headers()["content-type"]).toContain("application/json");
  const exportText = await exportResponse.text();
  expect(exportText).toContain("CAR-44 Synthetic Rewards");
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
