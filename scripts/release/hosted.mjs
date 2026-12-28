import { appendFileSync } from "node:fs";
import { productionOrigin, rollbackGuidance, supabaseOrigin, vercelProject, vercelTeam } from "./contract.mjs";

const requiredVariables = ["APP_ENV", "APP_ORIGIN", "SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY"];

async function request(transport, url, headers = {}) {
  return transport(url, { headers, redirect: "manual", signal: AbortSignal.timeout(15_000) });
}

async function vercel(path, token, transport) {
  if (!token) throw new Error("Vercel credential is missing");
  const url = new URL(path, "https://api.vercel.com");
  url.searchParams.set("teamId", vercelTeam);
  const response = await request(transport, url, { Authorization: `Bearer ${token}` });
  if (!response.ok) throw new Error("Vercel metadata request failed");
  return response.json();
}

export async function checkConfiguration({ token, publishableKey, transport = fetch }) {
  const project = await vercel(`/v9/projects/${vercelProject}`, token, transport);
  if (project.id !== vercelProject || project.accountId !== vercelTeam || project.name !== "card-benefits") {
    throw new Error("Vercel project identity mismatch");
  }

  const { envs } = await vercel(`/v10/projects/${vercelProject}/env?decrypt=false`, token, transport);
  if (!Array.isArray(envs)) throw new Error("Vercel environment metadata is missing");
  for (const key of requiredVariables) {
    const variables = envs.filter((entry) => entry?.key === key);
    if (variables.length !== 1 || variables[0].gitBranch ||
        !Array.isArray(variables[0].target) || variables[0].target.length !== 1 ||
        variables[0].target[0] !== "production") {
      throw new Error(`Expected exactly one production-only Vercel variable named ${key}`);
    }
  }
  if (envs.some((entry) => !requiredVariables.includes(entry?.key))) {
    throw new Error("Unexpected variable metadata in the Vercel project");
  }

  if (!/^sb_publishable_[\w-]+$/.test(publishableKey ?? "")) throw new Error("Supabase publishable key is missing or malformed");
  const response = await request(transport, `${supabaseOrigin}/auth/v1/settings`, { apikey: publishableKey });
  if (!response.ok) throw new Error("Supabase Auth settings are unavailable");
  const settings = await response.json();
  if (settings.external?.google !== true ||
      Object.entries(settings.external).some(([name, enabled]) => name !== "google" && enabled !== false)) {
    throw new Error("Supabase Auth must have only Google enabled");
  }
}

export function checkBuildConfiguration(env) {
  if (env.APP_ENV !== "production" || env.APP_ORIGIN !== productionOrigin ||
      env.SUPABASE_URL !== supabaseOrigin ||
      !/^sb_publishable_[\w-]+$/.test(env.SUPABASE_PUBLISHABLE_KEY ?? "")) {
    throw new Error("Vercel production build settings do not identify the Card Benefits targets");
  }
}

export async function smoke({ token, sha, transport = fetch }) {
  const host = new URL(productionOrigin).hostname;
  const alias = await vercel(`/v4/aliases/${host}?projectId=${vercelProject}`, token, transport);
  if (alias.alias !== host || alias.projectId !== vercelProject ||
      alias.redirect || !/^dpl_[a-zA-Z0-9]+$/.test(alias.deploymentId ?? "")) {
    throw new Error("Production alias does not identify a Card Benefits deployment");
  }
  const deployment = await vercel(`/v13/deployments/${alias.deploymentId}`, token, transport);
  const identities = [deployment.projectId, deployment.project?.id].filter((id) => id !== undefined);
  if (!identities.length || identities.some((id) => id !== vercelProject) || deployment.target !== "production" ||
      deployment.readyState !== "READY" || deployment.meta?.cardBenefitsCommit !== sha) {
    throw new Error("The production alias does not report the expected Vercel deployment revision");
  }

  const [privacy, cards] = await Promise.all([
    request(transport, `${productionOrigin}/privacy`),
    request(transport, `${productionOrigin}/cards`),
  ]);
  if (privacy.status !== 200 || ![302, 303, 307, 308].includes(cards.status) ||
      cards.headers.get("location") !== `${productionOrigin}/sign-in`) {
    throw new Error("Public or signed-out production smoke check failed");
  }
}

export async function smokeWithGuidance(options, report) {
  try {
    await smoke(options);
  } catch (error) {
    report(rollbackGuidance(options.sha));
    throw error;
  }
}

if (import.meta.main) {
  const { RELEASE_SHA: sha, VERCEL_TOKEN: token, SUPABASE_PUBLISHABLE_KEY: publishableKey, GITHUB_STEP_SUMMARY: summary } = process.env;
  const mode = process.argv[2];
  try {
    if (mode === "config") await checkConfiguration({ token, publishableKey });
    else if (mode === "build-config") checkBuildConfiguration(process.env);
    else if (mode === "smoke") await smokeWithGuidance({ token, sha }, (note) => appendFileSync(summary, note));
    else throw new Error("Unknown hosted check");
    console.log(`Hosted ${mode} check passed.`);
  } catch {
    // Response bodies, fetch errors and Vercel configuration may contain values.
    console.error(`Hosted ${mode} check failed. See the release runbook.`);
    process.exitCode = 1;
  }
}
