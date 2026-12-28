import { appendFileSync, readFileSync } from "node:fs";
import { commit, git, run } from "../tooling/runtime.mjs";
import { assertCurrent, qualifyRelease, repository, requireSuccessfulJobs } from "./contract.mjs";

export function mainHead() {
  return run("gh", ["api", `repos/${repository}/git/ref/heads/main`, "--jq", ".object.sha"], { capture: true });
}

export function assertReleaseCheckout(sha) {
  commit(sha);
  assertCurrent(sha, mainHead());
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
  appendFileSync(process.env.GITHUB_OUTPUT, `sha=${sha}\n`);
}
