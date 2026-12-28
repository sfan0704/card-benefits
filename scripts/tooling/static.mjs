import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { isBuiltin } from "node:module";
import ts from "typescript";
import { git, root, Unavailable } from "./runtime.mjs";

const migrationDirectory = "supabase/migrations/";
const code = /\.(?:mjs|ts|tsx)$/;
const formatting = /\.(?:css|json|md|mjs|sh|sql|toml|ts|tsx|ya?ml)$/;
const credential = /(?:-----BEGIN (?:[A-Z ]+ )?PRIVATE KEY-----|\b(?:github_pat_|gh[pousr]_)[A-Za-z0-9_]{30,}|\bsb_secret_[A-Za-z0-9_-]{16,}|\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{16,})/;

export function comparisonBase() {
  try {
    const base = process.env.CARD_BASE_SHA;
    if (base) {
      if (!/^[a-f0-9]{40}$/.test(base)) throw new Error("CARD_BASE_SHA must be a full commit SHA");
      return git("rev-parse", `${base}^{commit}`);
    }
    return git("merge-base", "HEAD", "refs/remotes/origin/main");
  } catch {
    throw new Unavailable("Migration and diff checks require origin/main or a valid CARD_BASE_SHA");
  }
}

export function checkMigrations(base, paths) {
  const migrations = paths.filter((path) => path.startsWith(migrationDirectory));
  const published = git("ls-tree", "-r", "--name-only", base, "--", migrationDirectory).split("\n").filter(Boolean);
  const previousVersion = published.map((path) => path.slice(migrationDirectory.length, migrationDirectory.length + 14)).sort().at(-1);
  const used = new Set();
  for (const path of migrations) {
    const version = /^supabase\/migrations\/(\d{14})_[a-z0-9_]+\.sql$/.exec(path)?.[1];
    if (!version || used.has(version) || (!published.includes(path) && previousVersion && version <= previousVersion)) {
      throw new Error(`Migration order or file name is invalid: ${path}`);
    }
    used.add(version);
  }
  if (published.some((path) => !migrations.includes(path)) || git("diff", "--name-only", "--diff-filter=M", base, "--", migrationDirectory).split("\n").some((path) => published.includes(path))) {
    throw new Error("Published migrations are immutable");
  }
}

function moduleImports(file, source) {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const imports = [];
  const client = tree.statements.some((statement) => ts.isExpressionStatement(statement) &&
    ts.isStringLiteral(statement.expression) && statement.expression.text === "use client");
  function visit(node) {
    let specifier;
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) specifier = node.moduleSpecifier;
    if (ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        (ts.isIdentifier(node.expression) && ["require", "requireResolve"].includes(node.expression.text)))) {
      specifier = node.arguments[0];
      if (file.startsWith("src/") && (!specifier || !ts.isStringLiteralLike(specifier))) {
        throw new Error(`Use literal module specifiers in application code: ${file}`);
      }
    }
    if (specifier && ts.isStringLiteralLike(specifier)) imports.push(specifier.text);
    ts.forEachChild(node, visit);
  }
  visit(tree);
  return { client, imports, parseError: tree.parseDiagnostics.length > 0 };
}

function checkImports(paths) {
  const dependencies = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  const declared = new Set([...Object.keys(dependencies.dependencies), ...Object.keys(dependencies.devDependencies)]);
  const typePackages = new Set(["@types/node", "@types/react", "@types/react-dom"]);
  // Next owns the React DOM entry point and TypeScript loads these declarations.
  const used = new Set([...typePackages, "react-dom"]);
  const localImports = new Map();
  const clientFiles = [];
  for (const file of paths.filter((path) => code.test(path))) {
    if (file.endsWith(".d.ts")) continue;
    const { client, imports, parseError } = moduleImports(file, readFileSync(join(root, file), "utf8"));
    if (parseError) throw new Error(`Syntax lint failed: ${file}`);
    if (client) clientFiles.push(file);
    const resolved = imports.map((name) => name.startsWith(".") ? relative(root, resolve(root, dirname(file), name)) : name);
    localImports.set(file, resolved);
    for (const [index, specifier] of imports.entries()) {
      const module = resolved[index];
      if (file.startsWith("src/domain/") && !module.startsWith("src/domain/")) throw new Error(`Domain import boundary: ${file}`);
      if (file.startsWith("src/server/") && /^(src\/(?:app|components|product)\/)/.test(module)) throw new Error(`Server import boundary: ${file}`);
      if (!specifier.startsWith(".") && !isBuiltin(specifier)) {
        const name = specifier.split("/").slice(0, specifier.startsWith("@") ? 2 : 1).join("/");
        if (!declared.has(name)) throw new Error(`Undeclared package ${name} in ${file}`);
        used.add(name);
      }
    }
  }
  for (const file of clientFiles) {
    const queue = [file];
    const visited = new Set();
    while (queue.length) {
      const path = queue.pop();
      if (visited.has(path)) continue;
      visited.add(path);
      for (const dependency of localImports.get(path) ?? []) {
        if (dependency.startsWith("src/server/") || dependency.startsWith("@supabase/") || dependency === "server-only") {
          throw new Error(`Client import boundary: ${file}`);
        }
        queue.push([dependency, `${dependency}.ts`, `${dependency}.tsx`, `${dependency}/index.ts`].find((candidate) => localImports.has(candidate)) ?? dependency);
      }
    }
  }
  for (const name of declared) {
    if (!used.has(name)) throw new Error(`Unused direct dependency: ${name}`);
  }
}

export function staticChecks({ iterate = false } = {}) {
  const paths = [...new Set(git("ls-files", "--cached", "--others", "--exclude-standard", "-z").split("\0"))]
    .filter((path) => path && existsSync(join(root, path)));
  checkImports(paths);
  if (iterate) return;

  const base = comparisonBase();
  checkMigrations(base, paths);
  try {
    git("diff", "--check", base, "--");
  } catch {
    throw new Error("Diff whitespace check failed");
  }
  for (const path of paths.filter((name) => formatting.test(name) || name === ".env.example")) {
    const source = readFileSync(join(root, path), "utf8");
    if (credential.test(source)) throw new Error(`Possible committed credential in ${path}`);
  }
}
