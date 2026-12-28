import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { compareSchema, releaseDatabase } from "../../scripts/release/database.mjs";
import { databaseContainer, ownsStack, schemaDumpArgs } from "../../scripts/tooling/stack.mjs";
import { run } from "../../scripts/tooling/runtime.mjs";

const db = ["--username", "postgres", "--dbname", "postgres"];
const exec = (command, args, input) => run("docker", ["exec", "-i", databaseContainer, command, ...db, ...args], {
  capture: true, input, timeout: 60_000,
  diagnostic: (stderr) => stderr.trim().split("\n")[0],
});
const sql = (input) => exec("psql", ["-XqAt", "--set", "ON_ERROR_STOP=1", "--set", "VERBOSITY=verbose"], input);
const dump = () => exec("pg_dump", schemaDumpArgs);
const script = (name) => readFileSync(new URL(`../../scripts/release/${name}.sql`, import.meta.url), "utf8");

test("the disposable database blocks promotion on actual drift and failed migration", () => {
  assert.ok(ownsStack("database"), "Requires the validation profile's owned disposable stack");
  const replayed = dump();
  let promoted = false;
  let migrationAttempted = false;
  const attempt = () => {
    releaseDatabase({
      checkRevision() {},
      readHistory: () => ["20260803000100"],
      checkDrift: () => compareSchema(dump(), replayed),
      migrate() {
        migrationAttempted = true;
        sql("begin; create table app.car152_failed_migration(id int); select 1 / 0; commit;");
      },
    });
    promoted = true;
  };

  sql("create table app.car152_schema_drift(id int);");
  try {
    assert.throws(attempt, /schema differs/);
    assert.equal(migrationAttempted, false);
    assert.equal(promoted, false);
  } finally {
    sql("drop table app.car152_schema_drift;");
  }

  assert.throws(attempt, /22012: division by zero/);
  assert.equal(migrationAttempted, true);
  assert.equal(promoted, false);
  assert.equal(sql("select to_regclass('app.car152_failed_migration') is null;"), "t");
});

test("maintenance inventories four schemas with no SELECT or writes on private objects", () => {
  assert.ok(ownsStack("database"), "Requires the validation profile's owned disposable stack");
  const role = "card_benefits_maintenance";
  const asRole = (query) => sql(`set role ${role};\n${query}`);
  sql(script("provision-maintenance"));
  sql(`grant ${role} to postgres with set true;`);
  try {
    assert.equal(asRole("begin read only; select 1; commit;"), "1");
    const inventory = JSON.parse(asRole(script("maintenance")));
    assert.deepEqual([...new Set(inventory.map((entry) => entry.schema_name))], ["app", "app_private", "audit", "catalog"]);
    assert.ok(inventory.some((entry) => entry.relation_name === "user_cards" && entry.row_security));
    for (const command of [
      "select * from app.user_cards;",
      "select * from app_private.users;",
      "select * from auth.users;",
      "delete from app.user_cards;",
      "create table app.car152_forbidden(id int);",
      "select * from pg_catalog.pg_authid;",
    ]) assert.throws(() => asRole(command), /42501: permission denied/);

    sql(`grant usage on schema app to ${role}; grant select (id) on app.user_cards to ${role};`);
    try {
      assert.throws(() => asRole(script("maintenance")), /P0001: Unexpected maintenance role or effective privilege/);
    } finally {
      sql(`revoke select (id) on app.user_cards from ${role}; revoke usage on schema app from ${role};`);
    }
  } finally {
    sql(`revoke connect on database postgres from ${role}; drop role ${role};`);
  }
});
