import { fileURLToPath } from "node:url";

import { loadCatalogRepository } from "../src/catalog/repository.ts";

try {
  const catalogRoot = fileURLToPath(new URL("../catalog/products/", import.meta.url));
  const packages = loadCatalogRepository(catalogRoot);
  process.stdout.write(`${JSON.stringify({ schemaVersion: 1, packages }, null, 2)}\n`);
} catch (error) {
  const reason = error instanceof Error ? error.message : "unknown validation error";
  process.stderr.write(`Catalog validation failed: ${reason}\n`);
  process.exitCode = 1;
}
