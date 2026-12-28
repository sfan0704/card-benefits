import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";

export const root = realpathSync(new URL("../../", import.meta.url));
export const stateDir = join(root, ".workspace");
const hash = createHash("sha256").update(root).digest("hex");
const basePort = 20000 + (Number.parseInt(hash.slice(0, 8), 16) % 7000) * 6;
export const workspace = Object.freeze({
  projectId: `card-benefits-${hash.slice(0, 12)}`,
  publicPort: basePort,
  reviewPort: basePort + 1,
  apiPort: basePort + 2,
  dbPort: basePort + 3,
  shadowPort: basePort + 4,
});
export const appOrigin = `http://127.0.0.1:${workspace.reviewPort}`;
export const apiOrigin = `http://127.0.0.1:${workspace.apiPort}`;
export const supabaseVersion = "2.117.0";

export class Unavailable extends Error {}

export function run(command, args, options = {}) {
  const { capture, quiet, diagnostic, ...rest } = options;
  const result = spawnSync(command, args, {
    cwd: root,
    encoding: "utf8",
    stdio: capture || quiet ? ["pipe", "pipe", "pipe"] : "inherit",
    maxBuffer: 16 * 1024 * 1024,
    ...rest,
  });
  if (result.error?.code === "ENOENT") throw new Unavailable(`${command} is unavailable`);
  if (result.error || result.status !== 0) {
    const detail = diagnostic?.(result.stderr ?? "");
    throw new Error(`${command} failed (${result.status ?? result.signal ?? result.error?.code})${detail ? `: ${detail}` : ""}`);
  }
  return result.stdout?.trim();
}

export function git(...args) {
  return run("git", args, { capture: true });
}

export function assertSafeEnvironment() {
  const applicationVariable = /^(APP_ENV|APP_ORIGIN|DATABASE_URL|POSTGRES_URL.*|PG(?:HOST|PORT|DATABASE|USER|PASSWORD|SERVICE|OPTIONS|SSL.*)|SUPABASE_.*|NEXT_PUBLIC_.*|VERCEL(?:_.*)?|ALLOW_LOCAL_.*|FULL_STACK_TEST_PASSWORD|GOOGLE_(?:CLIENT|OAUTH).*|PLAID_.*|AKOYA_.*|MX_(?:API|CLIENT).*|CARD_VALIDATION_REVIEW|CARD_REVIEW_EVIDENCE|NODE_ENV|NODE_OPTIONS)$/;
  const unsafe = Object.keys(process.env).filter((name) => applicationVariable.test(name));
  if (unsafe.length) throw new Error(`Inherited application configuration is forbidden: ${unsafe.join(", ")}`);
  if (readdirSync(root).some((name) => /^\.env(?:$|\.)/.test(name) && name !== ".env.example")) {
    throw new Error("Use a checkout without application .env files");
  }
}

export function commit(expected = process.env.EXPECTED_COMMIT) {
  const head = git("rev-parse", "HEAD");
  if (expected !== undefined && (!/^[a-f0-9]{40}$/.test(expected) || head !== expected)) {
    throw new Error("Expected commit does not match the checkout");
  }
  return head;
}

export function cleanCommit() {
  const head = commit();
  if (git("status", "--porcelain=v1", "--untracked-files=normal")) {
    throw new Error("Review requires a clean checkout of the expected commit");
  }
  return head;
}

export function requireToolchain() {
  const node = readFileSync(join(root, ".nvmrc"), "utf8").trim();
  const npm = JSON.parse(readFileSync(join(root, "package.json"), "utf8")).packageManager.split("@")[1];
  if (process.versions.node !== node || run("npm", ["--version"], { capture: true }) !== npm) {
    throw new Unavailable(`Use Node ${node} and npm ${npm}`);
  }
}

export function requireDocker() {
  let endpoint;
  try {
    const context = process.env.DOCKER_CONTEXT || run("docker", ["context", "show"], { capture: true });
    endpoint = (!process.env.DOCKER_CONTEXT && process.env.DOCKER_HOST) || run("docker", ["context", "inspect", context, "--format", "{{.Endpoints.docker.Host}}"], { capture: true });
  } catch {
    throw new Unavailable("A reachable local Docker daemon is required");
  }
  if (!endpoint.startsWith("unix://") && !endpoint.startsWith("npipe://")) {
    throw new Error("Use a local Docker socket for a disposable stack");
  }
  try {
    run("docker", ["info", "--format", "{{.ServerVersion}}"], { capture: true, timeout: 10_000 });
  } catch {
    throw new Unavailable("A reachable local Docker daemon is required");
  }
}

export function requireSupabase() {
  if (run("supabase", ["--version"], { capture: true }) !== supabaseVersion) {
    throw new Unavailable(`Use Supabase CLI ${supabaseVersion}`);
  }
}

export function browserPath() {
  const override = process.env.CARD_VALIDATION_CHROMIUM;
  if (override && !existsSync(override)) throw new Unavailable("Configured Chromium executable is unavailable");
  return override;
}
