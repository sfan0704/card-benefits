import { defineConfig, devices } from "@playwright/test";
import { browserPath, workspace } from "./scripts/tooling/runtime.mjs";

const port = workspace.publicPort;
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  forbidOnly: true,
  retries: 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: "list",
  outputDir: "test-results/public",
  use: {
    baseURL,
    launchOptions: { executablePath: browserPath() },
  },
  projects: [
    { name: "desktop-chrome", use: devices["Desktop Chrome"] },
    { name: "mobile-chrome", use: devices["Pixel 7"] },
  ],
  webServer: {
    command: `npm run dev:local -- --hostname 127.0.0.1 --port ${port}`,
    url: `${baseURL}/use-soon`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: { CI: "false", NEXT_TELEMETRY_DISABLED: "1", CARD_VALIDATION_HIDE_DEV_INDICATOR: "1" },
  },
});
