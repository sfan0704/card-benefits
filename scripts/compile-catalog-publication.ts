import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { compileCatalogPublication } from "../src/catalog/compile-publication.ts";
import { validateCatalogPackage } from "../src/catalog/validate-package.ts";

const inputPath = process.argv[2];

if (inputPath === undefined || process.argv.length !== 3) {
  process.stderr.write("Usage: npm run catalog:compile -- <catalog-package.json>\n");
  process.exitCode = 1;
} else {
  try {
    const source = readFileSync(resolve(inputPath), "utf8");
    const catalogPackage = validateCatalogPackage(JSON.parse(source) as unknown);
    process.stdout.write(compileCatalogPublication(catalogPackage));
  } catch (error) {
    const reason = error instanceof Error ? error.message : "unknown catalog compilation error";
    process.stderr.write(`Catalog compilation failed: ${reason}\n`);
    process.exitCode = 1;
  }
}
