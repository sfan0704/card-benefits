import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { schemaBaseline } from "../../scripts/tooling/stack.mjs";

const repo = resolve(import.meta.dirname, "../..");

function fixture(t, fakeSupabase = false) {
  const cwd = mkdtempSync(join(tmpdir(), "card-validation-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  mkdirSync(join(cwd, "bin"));
  for (const path of ["scripts", "package.json", ".nvmrc", ".gitignore", "supabase/config.toml", "supabase/migrations"]) {
    cpSync(join(repo, path), join(cwd, path), { recursive: true });
  }
  symlinkSync(join(repo, "node_modules"), join(cwd, "node_modules"), "dir");
  const localEnv = { ...process.env, PATH: `${cwd}/bin:${process.env.PATH}` };
  delete localEnv.EXPECTED_COMMIT;
  for (const [command, args] of [
    ["git", ["init", "-q"]], ["git", ["add", "."]],
    ["git", ["-c", "user.name=Validation", "-c", "user.email=test@example.com", "commit", "-qm", "fixture"]],
  ]) {
    assert.equal(spawnSync(command, args, { cwd, env: localEnv }).status, 0);
  }
  writeFileSync(join(cwd, ".git/info/exclude"), "/bin/\n");
  if (fakeSupabase) {
    writeFileSync(join(cwd, "bin/docker"), `#!/bin/sh
case "$*" in
  "context show") echo default ;;
  "context inspect "*) echo unix:///synthetic.sock ;;
  "info "*) echo 28.0.0 ;;
  "ps "*) ;;
  "network ls "*) [ ! -e .workspace/synthetic-network ] || echo present ;;
  "network create "*) touch .workspace/synthetic-network ;;
  "network rm "*) rm .workspace/synthetic-network ;;
  "volume ls "*) ;;
  *) exit 9 ;;
esac
`, { mode: 0o755 });
    writeFileSync(join(cwd, "bin/supabase"), `#!/bin/sh
case "$1" in
  --version) echo 2.117.0 ;;
  start) exit 42 ;;
  stop) touch .workspace/synthetic-stop ;;
  *) exit 9 ;;
esac
`, { mode: 0o755 });
  } else {
    writeFileSync(join(cwd, "bin/docker"), "#!/bin/sh\nexit 127\n", { mode: 0o755 });
  }
  function run(args, env = {}) {
    return spawnSync(process.execPath, args, { cwd, env: { ...localEnv, ...env }, encoding: "utf8", timeout: 15_000 });
  }
  return { cwd, run };
}

test("review rejects inherited hosted config and an unexpected commit", (t) => {
  const { cwd, run } = fixture(t);
  const hosted = run(["scripts/tooling.mjs", "review:start"], { SUPABASE_URL: "https://hosted.example.invalid" });
  assert.notEqual(hosted.status, 0);
  assert.match(hosted.stderr, /Inherited application configuration is forbidden: SUPABASE_URL/);
  assert.doesNotMatch(hosted.stderr, /hosted\.example/);

  const wrongHead = run(["scripts/tooling.mjs", "review:start"], { EXPECTED_COMMIT: "0".repeat(40) });
  assert.notEqual(wrongHead.status, 0);
  assert.match(wrongHead.stderr, /Expected commit does not match the checkout/);
  assert.equal(existsSync(join(cwd, ".workspace")), false);
});

test("an unavailable database profile exits nonzero", (t) => {
  const { run } = fixture(t);
  const result = run(["scripts/validate.mjs", "database"]);
  assert.notEqual(result.status, 0);
  assert.match(result.stdout, /unavailable database/);
  assert.doesNotMatch(result.stdout, /passed\s+database/);
});

test("review tears the disposable stack down when startup fails before the app starts", (t) => {
  const { cwd, run } = fixture(t, true);
  const result = run(["scripts/tooling.mjs", "review:start"], { DOCKER_CONTEXT: "default" });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /supabase failed \(42\)/);
  assert.equal(existsSync(join(cwd, ".workspace/synthetic-stop")), true);
  for (const path of [".workspace/stack", ".workspace/review.json", ".workspace/synthetic-network", "public/card-benefits-review.json"]) {
    assert.equal(existsSync(join(cwd, path)), false, path);
  }
});

test("review refuses to load checkout dotenv files", (t) => {
  const { cwd, run } = fixture(t);
  writeFileSync(join(cwd, ".env.local"), "APP_ENV=preview\n");
  const result = run(["scripts/tooling.mjs", "review:start"]);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /checkout without application .env files/);
  assert.equal(existsSync(join(cwd, ".workspace")), false);
});

test("schema baseline removes random psql guards even at end of file", () => {
  const ddl = "CREATE SCHEMA app;";
  const head = "1".repeat(40);
  assert.equal(schemaBaseline(`\\restrict initial-guard\n${ddl}\n\\unrestrict final-guard`, head),
    `-- Commit: ${head}\n${ddl}\n`);
});
