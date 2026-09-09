import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { relative, resolve, sep } from "node:path";

import { validateCatalogPackage, type ValidatedCatalogPackage } from "./validate-package.ts";

export interface CatalogPackageSource {
  relativePath: string;
  sourceText: string;
}

export interface CatalogManifestEntry {
  path: string;
  packageId: string;
  productVersionKey: string;
  kind: ValidatedCatalogPackage["kind"];
  reviewStatus: ValidatedCatalogPackage["review"]["status"];
  contentSha256: string;
}

type CanonicalJson = null | boolean | number | string | readonly CanonicalJson[] | { readonly [key: string]: CanonicalJson };

function assertCanonicalJson(value: unknown, path = "value"): asserts value is CanonicalJson {
  if (value === null || typeof value === "boolean" || typeof value === "string") return;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error(`${path} contains a non-finite number`);
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => assertCanonicalJson(item, `${path}[${index}]`));
    return;
  }
  if (typeof value === "object") {
    for (const [key, item] of Object.entries(value)) {
      if (item === undefined) throw new Error(`${path}.${key} is undefined`);
      assertCanonicalJson(item, `${path}.${key}`);
    }
    return;
  }
  throw new Error(`${path} is not JSON data`);
}

export function canonicalJson(value: unknown): string {
  assertCanonicalJson(value);
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const objectValue = value as { readonly [key: string]: CanonicalJson };
  return `{${Object.keys(objectValue).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(objectValue[key])}`).join(",")}}`;
}

export function catalogPackageDigest(catalogPackage: ValidatedCatalogPackage): string {
  return createHash("sha256").update(canonicalJson(catalogPackage), "utf8").digest("hex");
}

function normalizeRelativePath(value: string): string {
  const normalized = value.replaceAll("\\", "/");
  if (
    normalized.length === 0
    || normalized.startsWith("/")
    || normalized.split("/").includes("..")
    || !normalized.endsWith(".json")
  ) {
    throw new Error(`Invalid catalog package path: ${value}`);
  }
  return normalized;
}

function parseSource(source: CatalogPackageSource): { path: string; catalogPackage: ValidatedCatalogPackage } {
  const path = normalizeRelativePath(source.relativePath);
  let input: unknown;
  try {
    input = JSON.parse(source.sourceText);
  } catch {
    throw new Error(`${path} is not valid JSON`);
  }
  try {
    return { path, catalogPackage: validateCatalogPackage(input) };
  } catch (error) {
    const reason = error instanceof Error ? error.message : "unknown validation error";
    throw new Error(`${path}: ${reason}`);
  }
}

export function validateCatalogRepository(sources: readonly CatalogPackageSource[]): readonly CatalogManifestEntry[] {
  if (sources.length === 0) throw new Error("Catalog repository contains no product packages");

  const parsed = sources.map(parseSource).sort((left, right) => left.path.localeCompare(right.path));
  const paths = new Set<string>();
  const packageIds = new Set<string>();
  const productVersionKeys = new Set<string>();

  return parsed.map(({ path, catalogPackage }): CatalogManifestEntry => {
    const productVersionKey = [
      catalogPackage.issuer.slug,
      catalogPackage.product.slug,
      catalogPackage.product.versionLabel,
    ].join("/");

    if (paths.has(path)) throw new Error(`Duplicate catalog path: ${path}`);
    if (packageIds.has(catalogPackage.packageId)) {
      throw new Error(`Duplicate catalog package id: ${catalogPackage.packageId}`);
    }
    if (productVersionKeys.has(productVersionKey)) {
      throw new Error(`Duplicate catalog product version: ${productVersionKey}`);
    }

    paths.add(path);
    packageIds.add(catalogPackage.packageId);
    productVersionKeys.add(productVersionKey);

    return {
      path,
      packageId: catalogPackage.packageId,
      productVersionKey,
      kind: catalogPackage.kind,
      reviewStatus: catalogPackage.review.status,
      contentSha256: catalogPackageDigest(catalogPackage),
    };
  });
}

function discoverJsonFiles(rootDirectory: string, currentDirectory: string, files: string[]): void {
  const entries = readdirSync(currentDirectory, { withFileTypes: true })
    .sort((left, right) => left.name.localeCompare(right.name));

  for (const entry of entries) {
    const absolutePath = resolve(currentDirectory, entry.name);
    if (entry.isSymbolicLink()) throw new Error(`Catalog repository cannot contain symbolic links: ${entry.name}`);
    if (entry.isDirectory()) {
      discoverJsonFiles(rootDirectory, absolutePath, files);
    } else if (entry.isFile() && entry.name.endsWith(".json")) {
      files.push(relative(rootDirectory, absolutePath).split(sep).join("/"));
    }
  }
}

export function loadCatalogRepository(rootDirectory: string): readonly CatalogManifestEntry[] {
  const absoluteRoot = resolve(rootDirectory);
  const files: string[] = [];
  discoverJsonFiles(absoluteRoot, absoluteRoot, files);
  return validateCatalogRepository(files.map((relativePath) => ({
    relativePath,
    sourceText: readFileSync(resolve(absoluteRoot, relativePath), "utf8"),
  })));
}
