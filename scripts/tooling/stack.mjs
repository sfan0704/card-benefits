import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { schemas } from "../release/contract.mjs";
import { apiOrigin, requireDocker, requireSupabase, root, run, stateDir, workspace } from "./runtime.mjs";

const stackDir = join(stateDir, "stack");
const ownerFile = join(stackDir, "owner.json");
const network = `supabase_network_${workspace.projectId}`;
export const databaseContainer = `supabase_db_${workspace.projectId}`;
const excluded = "edge-runtime,imgproxy,logflare,mailpit,postgres-meta,realtime,storage-api,studio,supavisor,vector";

function supabase(command, ...args) {
  return run("supabase", [command, "--workdir", stackDir, ...args], {
    capture: true,
    timeout: 15 * 60_000,
    diagnostic: (stderr) => {
      const safe = stderr.split("\n")
        .filter((line) => /error|failed|invalid|unsupported|unknown|unable|refused|not found/i.test(line))
        .filter((line) => !/token|key|password|secret|-----BEGIN/i.test(line))
        .map((line) => line.replace(/(?:https?|postgres(?:ql)?):\/\/[^\s"'<>]+/gi, "[URL]"))
        .slice(-5)
        .join(" ").slice(0, 500);
      return safe ? `${command}: ${safe}` : command;
    },
  });
}

function prepare(migrations) {
  const migrationDir = join(stackDir, "supabase", "migrations");
  const sourceDir = join(root, "supabase", "migrations");
  if (migrations) {
    mkdirSync(migrationDir, { recursive: true });
    for (const file of migrations) cpSync(join(sourceDir, file), join(migrationDir, file));
  } else {
    cpSync(sourceDir, migrationDir, { recursive: true });
  }
  const source = readFileSync(join(root, "supabase", "config.toml"), "utf8");
  const configured = source
    .replace(/^project_id = "card-benefits"$/m, `project_id = "${workspace.projectId}"`)
    .replace(/^\[api\]$/m, `[api]\nport = ${workspace.apiPort}`);
  if (!configured.includes(`project_id = "${workspace.projectId}"`)) {
    throw new Error("Could not configure the disposable Supabase project");
  }
  writeFileSync(join(stackDir, "supabase", "config.toml"), `${configured}

[db]
port = ${workspace.dbPort}
shadow_port = ${workspace.shadowPort}
major_version = 17

[auth]
enabled = true
site_url = "http://127.0.0.1:${workspace.reviewPort}"

[auth.email]
enable_confirmations = false
`);
}

export function claimStack(purpose, migrations) {
  requireDocker();
  requireSupabase();
  mkdirSync(stateDir, { recursive: true });
  const containers = run("docker", ["ps", "-a", "--filter", `name=_${workspace.projectId}$`, "--format", "{{.Names}}"], { capture: true });
  const networks = run("docker", ["network", "ls", "--filter", `name=^${network}$`, "--format", "{{.Name}}"], { capture: true });
  const volumes = run("docker", ["volume", "ls", "--filter", `name=_${workspace.projectId}$`, "--format", "{{.Name}}"], { capture: true });
  if (containers || networks || volumes || existsSync(stackDir)) {
    throw new Error("Workspace already owns a stack or has stale state. Stop it before starting another");
  }
  mkdirSync(stackDir);
  try {
    writeFileSync(ownerFile, JSON.stringify({ projectId: workspace.projectId, purpose }));
    prepare(migrations);
  } catch (error) {
    rmSync(stackDir, { recursive: true, force: true });
    throw error;
  }
}

export function startStack({ auth = true } = {}) {
  run("docker", ["network", "create", "--driver", "bridge", "--opt", "com.docker.network.bridge.host_binding_ipv4=127.0.0.1", network], { capture: true });
  const exclusions = auth ? excluded : `${excluded},gotrue,kong,postgrest`;
  supabase("start", "--network-id", network, "--exclude", exclusions);
  const names = run("docker", ["ps", "--filter", `network=${network}`, "--format", "{{.Names}}"], { capture: true });
  if (!names) throw new Error("Disposable Supabase network has no running containers");
  for (const name of names.split("\n")) {
    const bindings = run("docker", ["port", name], { capture: true });
    if (bindings && bindings.split("\n").some((binding) => !/ -> 127\.0\.0\.1:\d+$/.test(binding))) {
      throw new Error("Disposable Supabase published a port outside loopback");
    }
  }
  if (!auth) return undefined;

  const config = JSON.parse(supabase("status", "--output", "json"));
  const publishableKey = config.PUBLISHABLE_KEY ?? config.ANON_KEY;
  const endpoint = new URL(config.API_URL ?? config.API);
  if (!["localhost", "127.0.0.1"].includes(endpoint.hostname) ||
      endpoint.port !== String(workspace.apiPort) || endpoint.protocol !== "http:" ||
      endpoint.username || endpoint.password || endpoint.pathname !== "/" || endpoint.search || endpoint.hash ||
      typeof publishableKey !== "string") {
    throw new Error("Supabase status did not identify the disposable loopback API");
  }
  return {
    APP_ENV: "integration",
    SUPABASE_URL: apiOrigin,
    SUPABASE_PUBLISHABLE_KEY: publishableKey,
    ALLOW_LOCAL_FULL_STACK_AUTH: "true",
    FULL_STACK_TEST_PASSWORD: "card-benefits-disposable-test-only",
  };
}

export function ownsStack(purpose) {
  if (!existsSync(ownerFile)) return false;
  const owner = JSON.parse(readFileSync(ownerFile, "utf8"));
  return owner.projectId === workspace.projectId && owner.purpose === purpose;
}

export function stopStack(purpose) {
  if (!ownsStack(purpose)) return;
  requireDocker();
  requireSupabase();
  const config = readFileSync(join(stackDir, "supabase", "config.toml"), "utf8");
  if (!config.includes(`project_id = "${workspace.projectId}"\n`)) throw new Error("Disposable stack project identity changed");
  let stopError;
  try {
    supabase("stop", "--no-backup");
  } catch (error) {
    stopError = error;
  }
  const networkExists = run("docker", ["network", "ls", "--filter", `name=^${network}$`, "--format", "{{.Name}}"], { capture: true });
  const remaining = run("docker", ["ps", "-a", "--filter", `name=_${workspace.projectId}$`, "--format", "{{.Names}}"], { capture: true });
  if (remaining) throw stopError ?? new Error("Disposable Supabase containers remain");
  if (networkExists) run("docker", ["network", "rm", network], { capture: true });
  const volumes = run("docker", ["volume", "ls", "--filter", `name=_${workspace.projectId}$`, "--format", "{{.Name}}"], { capture: true });
  if (volumes) throw stopError ?? new Error("Disposable Supabase volumes remain");
  rmSync(stackDir, { recursive: true });
}

function sqlFile(path) {
  console.log(`SQL ${path}`);
  run("docker", ["exec", databaseContainer, "psql", "-X", "-U", "postgres", "-v", "ON_ERROR_STOP=1", "-d", "postgres",
    "-f", `/tmp/card-validation/${path}`], { stdio: ["ignore", "ignore", "inherit"] });
}

export const schemaDumpArgs = ["--schema-only", "--no-comments", ...schemas.map((schema) => `--schema=${schema}`)];

// Normalize pg_dump's randomized psql guards and client/server version headers.
export function schemaBaseline(schema, commit) {
  const ddl = schema
    .replace(/^\\(?:un)?restrict [^\r\n]*(?:\r?\n|$)/gm, "")
    .replace(/^-- Dumped (?:from database|by pg_dump) version [^\r\n]*(?:\r?\n|$)/gm, "")
    .trim();
  return `-- Commit: ${commit}\n${ddl}\n`;
}

export function databaseChecks(commit) {
  claimStack("database");
  try {
    startStack({ auth: false });
    const directory = join(stateDir, "schema");
    mkdirSync(directory, { recursive: true });
    const schema = run("docker", ["exec", databaseContainer, "pg_dump", "-U", "postgres", "--no-owner", ...schemaDumpArgs, "postgres"], { capture: true });
    if (!schema.includes("CREATE SCHEMA app;") || !schema.includes("ROW LEVEL SECURITY")) {
      throw new Error("Schema baseline must include app schema and RLS");
    }
    writeFileSync(join(directory, "baseline.sql"), schemaBaseline(schema, commit));

    run("docker", ["exec", databaseContainer, "mkdir", "-p", "/tmp/card-validation/supabase"]);
    run("docker", ["cp", join(root, "supabase/tests"), `${databaseContainer}:/tmp/card-validation/supabase/tests`]);
    run("docker", ["cp", join(root, "supabase/seed.sql"), `${databaseContainer}:/tmp/card-validation/supabase/seed.sql`]);
    for (const path of readdirSync(join(root, "supabase/tests/preflight")).filter((name) => name.endsWith(".sql")).sort()) {
      sqlFile(`supabase/tests/preflight/${path}`);
    }
    sqlFile("supabase/seed.sql");
    for (const path of readdirSync(join(root, "supabase/tests/database")).filter((name) => name.endsWith("_test.sql")).sort()) {
      sqlFile(`supabase/tests/database/${path}`);
    }
    run(process.execPath, ["--test", "tests/release/database.test.mjs"]);
    for (const path of readdirSync(join(root, "supabase/tests/operator")).filter((name) => name.endsWith(".sql")).sort()) {
      sqlFile(`supabase/tests/operator/${path}`);
    }
  } catch (error) {
    try { stopStack("database"); } catch (cleanupError) { console.error(`Cleanup failed: ${cleanupError.message}`); }
    throw error;
  }
  stopStack("database");
}
