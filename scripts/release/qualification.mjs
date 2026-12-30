import { appendFileSync, readFileSync } from "node:fs";
import { commit, git, run } from "../tooling/runtime.mjs";
import { assertCurrent, codeqlPath, latestCodeqlRun, qualifyRelease, repository, requireCodeqlAnalysis, requireSuccessfulJobs } from "./contract.mjs";

export function mainHead() {
  return run("gh", ["api", `repos/${repository}/git/ref/heads/main`, "--jq", ".object.sha"], { capture: true });
}

export function assertReleaseCheckout(sha) {
  commit(sha);
  assertCurrent(sha, mainHead());
}

function actionsMetadata(endpoint) {
  return JSON.parse(run("gh", ["api", `repos/${repository}/actions/${endpoint}`], { capture: true }));
}

export function qualifyCodeql(sha, read = actionsMetadata) {
  assertCurrent(sha, sha);
  try {
    const endpoint = `workflows/${codeqlPath.split("/").at(-1)}`;
    const workflow = read(endpoint);
    const runs = `${endpoint}/runs?event=push&branch=main&head_sha=${sha}&per_page=100`;
    const initial = latestCodeqlRun(sha, workflow, read(runs));
    requireCodeqlAnalysis(initial, read(`runs/${initial.id}/attempts/${initial.run_attempt}/jobs?per_page=100`));
    const latest = latestCodeqlRun(sha, workflow, read(runs));
    if (latest.id !== initial.id || latest.run_attempt !== initial.run_attempt) {
      throw new Error("Latest CodeQL run or attempt changed during qualification");
    }
  } catch (error) {
    throw new Error(`CodeQL qualification failed. After CodeQL Analyze succeeds, rerun all jobs of the latest CI run for current main. ${error.message}`);
  }
}

if (import.meta.main) {
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
  const ci = event.workflow_run;
  const sha = qualifyRelease(process.env.GITHUB_REPOSITORY, ci, mainHead());
  const endpoint = `repos/${repository}/actions/runs/${ci.id}/attempts/${ci.run_attempt}/jobs?per_page=100`;
  const pages = JSON.parse(run("gh", ["api", "--paginate", "--slurp", endpoint], { capture: true }));
  if (!Array.isArray(pages) || pages.some((page) => !Array.isArray(page?.jobs))) {
    throw new Error("Actions did not return job metadata for the CI attempt");
  }
  requireSuccessfulJobs(ci, pages.flatMap(({ jobs }) => jobs));
  // Full-history checkout includes the successful release tags. A force rewind
  // of main must not allow stale application code to replace a newer release.
  for (const tag of git("tag", "--list", "release-*").split("\n").filter(Boolean)) {
    try {
      git("merge-base", "--is-ancestor", tag, sha);
    } catch {
      throw new Error("Release revision is behind an already verified release");
    }
  }
  commit(sha);
  qualifyCodeql(sha);
  assertCurrent(sha, mainHead());
  appendFileSync(process.env.GITHUB_OUTPUT, `sha=${sha}\n`);
}
