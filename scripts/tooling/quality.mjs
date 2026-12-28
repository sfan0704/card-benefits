import { mkdirSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { git, root, run, stateDir } from "./runtime.mjs";

export function coverage() {
  mkdirSync(stateDir, { recursive: true });
  const report = join(stateDir, "coverage.lcov");
  run(process.execPath, [
    "--test",
    "--experimental-test-coverage",
    "--test-coverage-include=src/**/*.ts",
    "--test-coverage-lines=95",
    "--test-coverage-branches=79",
    "--test-coverage-functions=98",
    "--test-reporter=spec", "--test-reporter-destination=stdout",
    "--test-reporter=lcov", `--test-reporter-destination=${report}`,
    "tests/**/*.test.ts",
  ]);

  const exceptions = new Set(JSON.parse(readFileSync(join(root, "tests/coverage-exceptions.json"), "utf8")));
  const source = new Set(git("ls-files", "--cached", "--others", "--exclude-standard", "-z", "--", "src")
    .split("\0").filter((name) => /\.ts$/.test(name) && !name.endsWith(".d.ts")));
  for (const file of exceptions) {
    if (!source.has(file)) throw new Error(`Remove stale coverage exception: ${file}`);
  }
  for (const entry of readFileSync(report, "utf8").split("end_of_record")) {
    const path = /^SF:(.+)$/m.exec(entry)?.[1];
    if (!path) continue;
    const found = Number(/^LF:(\d+)$/m.exec(entry)?.[1]);
    const hit = Number(/^LH:(\d+)$/m.exec(entry)?.[1]);
    if (!Number.isFinite(found) || !Number.isFinite(hit)) throw new Error(`Incomplete coverage for ${path}`);
    if (hit / found >= 0.85 && exceptions.has(path)) throw new Error(`Remove covered exception: ${path}`);
    if (hit / found < 0.85 && !exceptions.has(path)) throw new Error(`Line coverage below 85%: ${path}`);
    source.delete(path);
  }
  for (const file of source) {
    if (!exceptions.has(file)) throw new Error(`No unit coverage: ${file}`);
  }
}

export function bundleSize() {
  const directory = join(root, ".next", "static", "chunks");
  const files = readdirSync(directory, { recursive: true, encoding: "utf8" }).filter((name) => name.endsWith(".js"));
  if (files.length === 0) throw new Error("Build did not emit browser chunks");
  let total = 0;
  let largest = 0;
  for (const file of files) {
    const size = gzipSync(readFileSync(join(directory, file))).length;
    total += size;
    largest = Math.max(largest, size);
  }
  console.log(`Browser JavaScript gzip bytes: ${total} total, ${largest} largest chunk`);
  if (total > 350_000 || largest > 110_000) throw new Error("Browser JavaScript exceeds the bundle budget");
}
