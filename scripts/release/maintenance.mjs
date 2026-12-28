import { readFileSync, writeFileSync } from "node:fs";
import { poolerHost, projectRef, schemas } from "./contract.mjs";
import { run } from "../tooling/runtime.mjs";

const host = poolerHost(process.env.SUPABASE_POOLER_HOST);
const password = process.env.MAINTENANCE_DB_PASSWORD;
if (!password) throw new Error("Maintenance credential is missing");
const sql = readFileSync(new URL("./maintenance.sql", import.meta.url), "utf8");
const args = [
  "run", "--rm", "-i", "-e", "PGPASSWORD", "-e", "PGSSLMODE=verify-full", "-e", "PGSSLROOTCERT=system",
  "postgres:17", "psql", "-XqAt", "--no-password", "--set", "ON_ERROR_STOP=1",
  "--host", host, "--port", "5432", "--dbname", "postgres", "--username", `card_benefits_maintenance.${projectRef}`,
];
function query(input) {
  return run("docker", args, {
    capture: true, input, timeout: 2 * 60_000,
    env: { ...process.env, PGPASSWORD: password },
  });
}

if (query("begin read only; select 1; commit;") !== "1") throw new Error("Database health check failed");
const inventory = JSON.parse(query(sql));
if (!Array.isArray(inventory) || schemas.some((schema) => !inventory.some((entry) => entry.schema_name === schema))) {
  throw new Error("Maintenance schema inventory is incomplete");
}
writeFileSync("maintenance-schema.json", JSON.stringify(inventory, null, 2) + "\n", { mode: 0o600 });
console.log("Read-only health and schema inventory passed.");
