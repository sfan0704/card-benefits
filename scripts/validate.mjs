import {
  appOrigin, assertSafeEnvironment, commit, requireToolchain, run, Unavailable,
} from "./tooling/runtime.mjs";
import { staticChecks } from "./tooling/static.mjs";
import { bundleSize, coverage } from "./tooling/quality.mjs";
import { claimStack, databaseChecks, startStack, stopStack } from "./tooling/stack.mjs";
import { requireBrowser } from "./tooling/review.mjs";

const npm = (...args) => run("npm", args);
const script = (name) => npm("run", name);
const lint = (iterate) => staticChecks({ iterate });
const head = () => commit();
const profiles = {
  static: [
    ["lint, formatting, dependencies, secrets and migration order", () => lint(false)],
    ["production dependency audit", () => npm("audit", "--omit=dev", "--audit-level=high")],
    ["strict types", () => script("typecheck")],
    ["catalog", () => script("catalog:validate")],
  ],
  unit: [
    ["tests and coverage", coverage],
    ["disposable release qualification, configuration and rollback", () => run(process.execPath, ["--test", "tests/release/contract.test.mjs"])],
  ],
  build: [["production build and bundle budget", () => {
    run("npm", ["run", "build"], { env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" } });
    bundleSize();
  }]],
  database: [["disposable migration replay, RLS and schema baseline", () => databaseChecks(head())]],
  browser: [["public and authenticated browser journeys", () => {
    requireBrowser();
    script("test:e2e");
    claimStack("browser");
    try {
      const configuration = startStack();
      run("npm", ["run", "test:e2e:full-stack"], {
        env: { ...process.env, ...configuration, APP_ORIGIN: appOrigin },
      });
    } catch (error) {
      try { stopStack("browser"); } catch (cleanupError) { console.error(`Cleanup failed: ${cleanupError.message}`); }
      throw error;
    }
    stopStack("browser");
  }]],
  iterate: [
    ["lint", () => lint(true)],
    ["strict types", () => script("typecheck")],
    ["tests", () => npm("test")],
  ],
};

const requested = process.argv.slice(2);
const full = ["static", "unit", "build", "database", "browser"];
const selected = !requested.length || requested[0] === "review" ? full : [...new Set(requested)];
const results = [];
try {
  if (requested.length > 1 && (requested.includes("review") || requested.includes("iterate")) ||
      selected.some((profile) => !Object.hasOwn(profiles, profile))) {
    throw new Error("Use validate [review|iterate|static unit build database browser]");
  }
  assertSafeEnvironment();
  requireToolchain();
  console.log(`Validating checkout ${head()}`);
  for (const profile of selected) {
    for (const [name, check] of profiles[profile]) {
      try {
        check();
        results.push([profile, name, "passed"]);
      } catch (error) {
        results.push([profile, name, error instanceof Unavailable ? "unavailable" : "failed"]);
        console.error(`${profile}: ${name}: ${error.message}`);
      }
    }
  }
} catch (error) {
  results.push(["preflight", error.message, error instanceof Unavailable ? "unavailable" : "failed"]);
  for (const profile of selected) results.push([profile, "required preflight did not pass", "blocked"]);
}
for (const [profile, name, result] of results) console.log(`${result.padEnd(11)} ${profile} — ${name}`);
if (selected.includes("iterate")) console.log("Iterate checks do not satisfy review.");
if (results.some(([, , result]) => result !== "passed")) process.exitCode = 1;
