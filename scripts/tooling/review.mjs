import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { join } from "node:path";
import { setTimeout } from "node:timers/promises";
import { chromium } from "@playwright/test";
import {
  appOrigin, assertSafeEnvironment, browserPath, cleanCommit, root, run, stateDir, Unavailable, workspace,
} from "./runtime.mjs";
import { claimStack, ownsStack, startStack, stopStack } from "./stack.mjs";

const state = join(stateDir, "review.json");
const markerName = "card-benefits-review.json";
const publicDir = join(root, "public");
const marker = join(publicDir, markerName);
const evidence = join(stateDir, "evidence");

export function requireBrowser() {
  if (!existsSync(browserPath() ?? chromium.executablePath())) {
    throw new Unavailable("Install pinned Playwright Chromium with npm run agent:setup");
  }
}

function reviewRecord() {
  if (!existsSync(state)) throw new Error("No review stack is running for this checkout");
  return JSON.parse(readFileSync(state, "utf8"));
}

function processIdentity(pid) {
  try {
    return run("ps", ["-o", "lstart=", "-p", String(pid)], { capture: true });
  } catch {
    return undefined;
  }
}

async function verify(record) {
  if (record.commit !== cleanCommit() || record.url !== appOrigin || record.workspace !== workspace.projectId) {
    throw new Error("Review record does not match the expected commit and workspace");
  }
  if (!record.processIdentity || record.processIdentity !== processIdentity(record.pid)) {
    throw new Error("Review server is unavailable");
  }

  const response = await fetch(`${appOrigin}/${markerName}`, { redirect: "error", signal: AbortSignal.timeout(4000) });
  if (!response.ok || JSON.stringify(await response.json()) !== JSON.stringify(record.proof)) {
    throw new Error("Review server does not identify this exact checkout and commit");
  }
}

async function checkPort() {
  const listener = createServer();
  await new Promise((resolve, reject) => {
    listener.once("error", reject);
    listener.listen(workspace.reviewPort, "127.0.0.1", () => listener.close(resolve));
  });
}

export async function startReview() {
  assertSafeEnvironment();
  const commit = cleanCommit();
  if (existsSync(state) || existsSync(marker)) throw new Error("Stop the existing review first");
  await checkPort();
  claimStack("review");
  try {
    const authEnvironment = startStack();
    const proof = { commit, workspace: workspace.projectId, instance: randomUUID() };
    mkdirSync(publicDir, { recursive: true });
    writeFileSync(marker, JSON.stringify(proof), { flag: "wx" });
    const log = openSync(join(stateDir, "review-server.log"), "w", 0o600);
    let child;
    try {
      child = spawn(process.execPath, [
        "node_modules/next/dist/bin/next", "dev", "--hostname", "127.0.0.1", "--port", String(workspace.reviewPort),
      ], {
        cwd: root,
        detached: true,
        stdio: ["ignore", log, log],
        env: {
          ...process.env,
          ...authEnvironment,
          APP_ORIGIN: appOrigin,
          NEXT_TELEMETRY_DISABLED: "1",
          CARD_VALIDATION_HIDE_DEV_INDICATOR: "1",
        },
      });
    } finally {
      closeSync(log);
    }
    await new Promise((resolve, reject) => {
      child.once("spawn", resolve);
      child.once("error", reject);
    });
    child.unref();
    const record = {
      commit, url: appOrigin, workspace: workspace.projectId, pid: child.pid,
      processIdentity: processIdentity(child.pid), proof,
    };
    writeFileSync(state, JSON.stringify(record), { mode: 0o600 });
    if (!record.processIdentity) throw new Error("Review server did not start");
    for (let attempt = 0; attempt < 60; attempt += 1) {
      try {
        await verify(record);
        const response = await fetch(`${appOrigin}/sign-in`, { signal: AbortSignal.timeout(4000), redirect: "error" });
        if (response.ok && (await response.text()).includes("Test as Alex")) {
          console.log(JSON.stringify({ url: record.url, commit, workspace: record.workspace }));
          return;
        }
      } catch {
        if (child.exitCode !== null) break;
      }
      await setTimeout(1000);
    }
    throw new Error("Review server did not become ready with disposable sign-in");
  } catch (error) {
    try { await stopReview(); } catch (cleanupError) { console.error(`Cleanup failed: ${cleanupError.message}`); }
    throw error;
  }
}

export async function statusReview() {
  assertSafeEnvironment();
  const record = reviewRecord();
  await verify(record);
  console.log(JSON.stringify({ url: record.url, commit: record.commit, workspace: record.workspace }));
}

export async function stopReview() {
  if (!existsSync(state) && !existsSync(marker) && !ownsStack("review")) return;
  try {
    if (existsSync(state)) {
      const record = reviewRecord();
      if (record.workspace !== workspace.projectId || record.url !== appOrigin || !Number.isInteger(record.pid) || record.pid <= 1) {
        throw new Error("Review record does not belong to this workspace");
      }
      if (record.processIdentity && record.processIdentity === processIdentity(record.pid)) {
        process.kill(-record.pid, "SIGTERM");
        for (let attempt = 0; processIdentity(record.pid) === record.processIdentity && attempt < 40; attempt += 1) {
          await setTimeout(250);
        }
        if (processIdentity(record.pid) === record.processIdentity) process.kill(-record.pid, "SIGKILL");
      }
    }
  } finally {
    rmSync(marker, { force: true });
    stopStack("review");
    rmSync(state, { force: true });
  }
}

export async function captureReview() {
  assertSafeEnvironment();
  const record = reviewRecord();
  await verify(record);
  requireBrowser();
  const directory = evidence;
  rmSync(directory, { recursive: true, force: true });
  mkdirSync(directory, { recursive: true });
  const summary = join(directory, "summary.md");
  try {
    run("npm", ["run", "test:e2e:full-stack"], {
      env: { ...process.env, CARD_VALIDATION_REVIEW: "1", CARD_REVIEW_EVIDENCE: directory },
      timeout: 5 * 60_000,
    });
    await verify(record);
    for (const screenshot of ["desktop.png", "phone.png"]) {
      if (!existsSync(join(directory, screenshot))) throw new Error("Signed-in screenshot is missing");
    }
    writeFileSync(summary, `## Signed-in Card Benefits evidence

Commit \`${record.commit}\`

- Desktop and phone screenshots show the synthetic private portfolio.
- Two separate accounts exercised sign-in and owner isolation. Phone sign-out blocked private access while the desktop account remained signed in. The desktop account then exercised export, deletion request and its own sign-out.
- No serious or critical WCAG A/AA violations or browser errors were detected on the checked signed-in pages.
`);
  } catch (error) {
    rmSync(join(directory, "desktop.png"), { force: true });
    rmSync(join(directory, "phone.png"), { force: true });
    writeFileSync(summary, `## Browser assertions failed

Commit \`${record.commit}\`

See the browser step log for the failed assertion. No browser state or screenshots were retained.
`);
    try { await stopReview(); } catch (cleanupError) { console.error(`Cleanup failed: ${cleanupError.message}`); }
    throw error;
  }
}
