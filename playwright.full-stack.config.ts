import { defineConfig } from "@playwright/test";
import { appOrigin, browserPath, workspace } from "./scripts/tooling/runtime.mjs";

export default defineConfig({
  testDir: "./tests/full-stack-e2e",
  fullyParallel: false,
  forbidOnly: true,
  retries: 0,
  workers: 1,
  reporter: "list",
  outputDir: "test-results/full-stack",
  use: {
    baseURL: appOrigin,
    launchOptions: { executablePath: browserPath() },
    trace: "off",
    screenshot: "off",
    video: "off",
  },
  webServer: process.env.CARD_VALIDATION_REVIEW === "1" ? undefined : {
    command: `next dev --hostname 127.0.0.1 --port ${workspace.reviewPort}`,
    url: `${appOrigin}/sign-in`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: { NEXT_TELEMETRY_DISABLED: "1", CARD_VALIDATION_HIDE_DEV_INDICATOR: "1" },
  },
});
