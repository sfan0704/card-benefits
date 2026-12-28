import { readdirSync } from "node:fs";
import { join } from "node:path";
import { schemaBaseline, schemaDumpArgs, claimStack, startStack, stopStack, databaseContainer } from "../tooling/stack.mjs";
import { requireSupabase, root, run } from "../tooling/runtime.mjs";
import { poolerHost, projectRef } from "./contract.mjs";
import { assertReleaseCheckout } from "./qualification.mjs";

export function replayFiles(files, recorded) {
  const sorted = [...files].sort();
  if (!recorded.length || !sorted.every((file) => /^\d{14}_[a-z0-9_]+\.sql$/.test(file))) {
    throw new Error("Migration history metadata is missing or invalid");
  }
  const versions = sorted.map((file) => file.slice(0, 14));
  if (new Set(versions).size !== versions.length ||
      !recorded.every((version, index) => version === versions[index])) {
    throw new Error("Production migration history is not a prefix of the tested checkout");
  }
  return sorted.slice(0, recorded.length);
}

export function compareSchema(remote, replayed) {
  if (!remote.includes("CREATE SCHEMA app;") || !remote.includes("ROW LEVEL SECURITY") ||
      schemaBaseline(remote, "schema") !== schemaBaseline(replayed, "schema")) {
    throw new Error("Production schema differs from the recorded migration replay");
  }
}

export function releaseDatabase({ checkRevision, readHistory, checkDrift, migrate }) {
  checkRevision();
  const recorded = readHistory();
  checkDrift(recorded);
  checkRevision();
  migrate();
}

function migrateDatabase(sha, env) {
  requireSupabase();
  const host = poolerHost(env.SUPABASE_POOLER_HOST);
  const password = env.SUPABASE_DB_PASSWORD;
  if (!password) throw new Error("Production database credential is missing");
  const username = `postgres.${projectRef}`;
  const url = new URL(`postgresql://${username}@${host}:5432/postgres?sslmode=verify-full`);
  // Percent-encode all delimiters in the password before passing it to the CLI.
  const encodedPassword = encodeURIComponent(password);
  const databaseUrl = url.href.replace(`${username}@`, `${username}:${encodedPassword}@`);
  if (process.env.GITHUB_ACTIONS === "true") {
    for (const value of [encodedPassword, databaseUrl]) {
      console.log(`::add-mask::${value.replaceAll("%", "%25")}`);
    }
  }
  const postgres = (command, args, remote = false) => run("docker", [
    "exec", ...(remote ? ["-e", "PGPASSWORD", "-e", "PGSSLMODE=verify-full", "-e", "PGSSLROOTCERT=system"] : []),
    databaseContainer, command, ...args,
  ], { capture: true, env: remote ? { ...process.env, PGPASSWORD: password } : process.env, timeout: 3 * 60_000 });
  const remoteDb = ["--host", host, "--port", "5432", "--username", username, "--dbname", "postgres", "--no-password"];
  const localDb = ["--username", "postgres", "--dbname", "postgres", "--no-password"];
  const files = readdirSync(join(root, "supabase", "migrations"));
  const history = ["--no-psqlrc", "--tuples-only", "--no-align", "--set", "ON_ERROR_STOP=1", "--command",
    "begin read only; select version from supabase_migrations.schema_migrations order by version; commit;"];
  const readHistory = () => postgres("psql", [...remoteDb, "--quiet", ...history], true).split("\n").filter(Boolean);
  // Start with a full disposable stack, using its PostgreSQL client for both
  // dumps. Recreate it with only the prefix that the hosted database records.
  claimStack("release");
  try {
    startStack({ auth: false });
    releaseDatabase({
      checkRevision: () => assertReleaseCheckout(sha),
      readHistory,
      checkDrift(recorded) {
        const replay = replayFiles(files, recorded);
        stopStack("release");
        claimStack("release", replay);
        startStack({ auth: false });
        const remote = postgres("pg_dump", [...remoteDb, ...schemaDumpArgs, "--lock-wait-timeout=10s"], true);
        const local = postgres("pg_dump", [...localDb, ...schemaDumpArgs]);
        compareSchema(remote, local);
        if (readHistory().join("\n") !== recorded.join("\n")) {
          throw new Error("Production migration history changed during the drift check");
        }
        console.log(`Schema matches ${recorded.length} recorded migrations.`);
      },
      migrate() {
        run("supabase", ["db", "push", "--db-url", databaseUrl, "--dry-run"], { capture: true, timeout: 3 * 60_000 });
        assertReleaseCheckout(sha);
        run("supabase", ["db", "push", "--db-url", databaseUrl, "--yes"], { capture: true, timeout: 6 * 60_000 });
        const expected = [...files].sort().map((name) => name.slice(0, 14));
        if (readHistory().join("\n") !== expected.join("\n")) throw new Error("Migration history did not reach the release revision");
        console.log(`Database records all ${expected.length} tested migrations.`);
      },
    });
  } finally {
    stopStack("release");
  }
}

if (import.meta.main) {
  const { SUPABASE_DB_PASSWORD, SUPABASE_POOLER_HOST } = process.env;
  delete process.env.SUPABASE_DB_PASSWORD;
  migrateDatabase(process.env.RELEASE_SHA, { SUPABASE_DB_PASSWORD, SUPABASE_POOLER_HOST });
}
