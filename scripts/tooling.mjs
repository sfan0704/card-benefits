import {
  assertSafeEnvironment, requireDocker, requireSupabase, requireToolchain, run,
  supabaseVersion, Unavailable, workspace,
} from "./tooling/runtime.mjs";

async function main() {
  const [command, ...args] = process.argv.slice(2);
  if (args.length) throw new Error("Unexpected command arguments");
  switch (command) {
    case "workspace":
      console.log(JSON.stringify(workspace, null, 2));
      break;
    case "doctor":
      await doctor();
      break;
    case "session:setup":
    case "agent:setup":
      assertSafeEnvironment();
      requireToolchain();
      run("npm", ["ci", "--ignore-scripts"], { timeout: 5 * 60_000 });
      if (command === "agent:setup") {
        requireDocker();
        requireSupabase();
        run(process.execPath, ["node_modules/playwright/cli.js", "install", "chromium"], { timeout: 5 * 60_000 });
      }
      await doctor();
      break;
    case "review:start":
      requireToolchain();
      await (await import("./tooling/review.mjs")).startReview();
      break;
    case "review:status":
      await (await import("./tooling/review.mjs")).statusReview();
      break;
    case "review:evidence":
      await (await import("./tooling/review.mjs")).captureReview();
      break;
    case "review:stop":
      await (await import("./tooling/review.mjs")).stopReview();
      break;
    default:
      throw new Error("Unknown tooling command");
  }
}

async function doctor() {
  const checks = [
    ["safe checkout", assertSafeEnvironment],
    ["pinned Node and npm", requireToolchain],
    ["local Docker", requireDocker],
    [`Supabase CLI ${supabaseVersion}`, requireSupabase],
    ["Chromium", async () => (await import("./tooling/review.mjs")).requireBrowser()],
  ];
  for (const [name, check] of checks) {
    try {
      await check();
      console.log(`available   ${name}`);
    } catch (error) {
      const unavailable = error instanceof Unavailable || error.code === "ERR_MODULE_NOT_FOUND";
      console.log(`${unavailable ? "unavailable" : "blocked    "} ${name}`);
      if (!unavailable) process.exitCode = 1;
    }
  }
  console.log(`workspace   ${workspace.projectId}`);
}

try {
  await main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
