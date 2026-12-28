import { appendFileSync, readFileSync } from "node:fs";
import { commit, git, run } from "../tooling/runtime.mjs";
import { assertCurrent, qualifyRelease, repository } from "./contract.mjs";

export function mainHead() {
  return run("gh", ["api", `repos/${repository}/git/ref/heads/main`, "--jq", ".object.sha"], { capture: true });
}

export function assertReleaseCheckout(sha) {
  commit(sha);
  assertCurrent(sha, mainHead());
}

if (import.meta.main) {
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
  const sha = qualifyRelease(process.env.GITHUB_REPOSITORY, event.workflow_run, mainHead());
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
