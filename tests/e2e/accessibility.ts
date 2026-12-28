import { expect, type Page } from "@playwright/test";
import axe, { type AxeResults } from "axe-core";

export async function expectAccessible(page: Page) {
  await page.addScriptTag({ content: axe.source });
  const violations = await page.evaluate(async () => {
    const browserAxe = (window as Window & { axe?: typeof axe }).axe;
    if (!browserAxe) throw new Error("axe did not load");
    const results: AxeResults = await browserAxe.run(document, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] },
    });
    return results.violations
      .filter(({ impact }) => impact === "serious" || impact === "critical")
      .map(({ id, nodes }) => ({ id, targets: nodes.map(({ target }) => target) }));
  });
  expect(violations, "serious or critical WCAG A/AA violations").toEqual([]);
}
