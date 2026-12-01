// Where a work item's change has gone: its pull requests, the builds that ran with it, and the environments those
// builds and releases reached, with dates. Pure, so every rule is tested; the loader reads, the card shows this.

export interface PrInfo {
  id: number;
  title: string;
  repository: string;
  source: string;
  target: string;
  status: "active" | "completed" | "abandoned";
  draft?: boolean;
  created: string;
  closed?: string;
  url?: string;
}

export type RunResult = "succeeded" | "failed" | "inProgress" | "notStarted" | "canceled" | "skipped";

export interface StageRun {
  name: string;
  result: RunResult;
  at?: string;
}

export interface BuildInfo {
  id: number;
  number: string;
  pipeline: string;
  branch: string;
  result: RunResult;
  finished?: string;
  /** false when the build wasn't linked to the item but found as the first run on the target branch after the merge. */
  linked: boolean;
  /** Its deployment stages: the environments it reached. */
  stages: StageRun[];
  url?: string;
}

export interface ReleaseInfo {
  id: number;
  name: string;
  pipeline: string;
  environments: StageRun[];
  url?: string;
}

export interface ItemDelivery {
  id: number;
  title: string;
  type: string;
  state: string;
  pullRequests: PrInfo[];
  builds: BuildInfo[];
  releases: ReleaseInfo[];
}

export interface Reach {
  name: string;
  result: RunResult;
  /** When it first succeeded there, or when the latest attempt ended. */
  at?: string;
  /** The build or release that got it there. */
  source: string;
  url?: string;
}

export type VerdictPart =
  | { key: "nothingLinked" }
  | { key: "inReview"; since: string; count: number }
  | { key: "abandoned" }
  | { key: "merged"; branch: string; at: string }
  | { key: "notBuilt" }
  | { key: "built"; at: string }
  | { key: "buildFailed"; at: string }
  | { key: "inEnvironment"; name: string; at: string }
  | { key: "failedIn"; name: string; at?: string }
  | { key: "notYetIn"; name: string };

/** A stage that deploys: its name says so, or names an environment. Build and test stages are left out. */
export function isDeployStage(name: string): boolean {
  return /deploy|release|prod|stag|uat|\bqa\b|preprod|pre-prod|live|canary|environment|\bdev\b|sandbox|\bint\b|\btst\b|\bacc\b/i.test(name);
}

/** The environment a stage deploys to: "Deploy to Production" and "Deploy_Prod" read as "Production" and "Prod". */
export function environmentName(stage: string): string {
  const cleaned = stage
    .replace(/[_-]+/g, " ")
    .replace(/^\s*(deploy(ment)?|release)\s*(to|in|on)?\s*/i, "")
    .trim();
  return cleaned || stage.trim();
}

export const isProduction = (name: string) => /\bprod(uction)?\b|\blive\b|\bprd\b/i.test(name);

const RESULTS: Record<string, RunResult> = {
  succeeded: "succeeded",
  partiallysucceeded: "succeeded",
  failed: "failed",
  rejected: "failed",
  canceled: "canceled",
  cancelled: "canceled",
  skipped: "skipped",
  inprogress: "inProgress",
  queued: "inProgress",
  scheduled: "inProgress",
  notstarted: "notStarted",
  pending: "notStarted",
  undefined: "notStarted",
};

export function runResult(result: string | undefined, state?: string): RunResult {
  const value = (result || "").toLowerCase();
  if (value && value !== "none") return RESULTS[value] || "notStarted";
  const current = (state || "").toLowerCase();
  return current === "inprogress" ? "inProgress" : current === "completed" ? "succeeded" : RESULTS[current] || "notStarted";
}

const earlier = (a?: string, b?: string) => (!a ? b : !b ? a : a < b ? a : b);
const later = (a?: string, b?: string) => (!a ? b : !b ? a : a > b ? a : b);

/** Each environment the item's builds and releases reached: the first success there, or else the latest attempt. */
export function reachOf(item: Pick<ItemDelivery, "builds" | "releases">): Reach[] {
  const reach = new Map<string, Reach>();
  const add = (name: string, run: StageRun, source: string, url?: string) => {
    const key = name.toLowerCase();
    const known = reach.get(key);
    const link = url ? { url } : {};
    if (!known) {
      reach.set(key, { name, result: run.result, ...(run.at ? { at: run.at } : {}), source, ...link });
      return;
    }
    if (run.result === "succeeded") {
      if (known.result !== "succeeded")
        reach.set(key, { name: known.name, result: "succeeded", ...(run.at ? { at: run.at } : {}), source, ...link });
      else if (run.at && earlier(known.at, run.at) === run.at && run.at !== known.at)
        reach.set(key, { name: known.name, result: known.result, at: run.at, source, ...link });
    } else if (known.result !== "succeeded" && later(known.at, run.at) === run.at && run.at !== known.at)
      reach.set(key, { name: known.name, result: run.result, at: run.at, source, ...link });
  };
  for (const build of item.builds)
    for (const stage of build.stages)
      if (stage.result !== "skipped") add(environmentName(stage.name), stage, `${build.pipeline} ${build.number}`, build.url);
  for (const release of item.releases)
    for (const environment of release.environments)
      if (environment.result !== "notStarted" && environment.result !== "skipped")
        add(environment.name, environment, `${release.pipeline} ${release.name}`, release.url);
  return [...reach.values()].sort((a, b) => (a.at || "9").localeCompare(b.at || "9"));
}

/** The environments a pipeline of the item has, whether reached or not: for "not yet in Production". */
function knownEnvironments(item: Pick<ItemDelivery, "builds" | "releases">): string[] {
  return [
    ...item.builds.flatMap((build) => build.stages.map((stage) => environmentName(stage.name))),
    ...item.releases.flatMap((release) => release.environments.map((environment) => environment.name)),
  ];
}

/** One line on where the change is, as parts the card words in the person's language. */
export function verdict(item: ItemDelivery): VerdictPart[] {
  const prs = item.pullRequests;
  const merged = prs.filter((pr) => pr.status === "completed" && pr.closed).sort((a, b) => (a.closed || "").localeCompare(b.closed || ""));
  const open = prs.filter((pr) => pr.status === "active");
  const reach = reachOf(item);
  const parts: VerdictPart[] = [];
  if (!prs.length && !item.builds.length && !item.releases.length) return [{ key: "nothingLinked" }];
  if (merged.length) {
    const last = merged[merged.length - 1];
    parts.push({ key: "merged", branch: last.target.replace(/^refs\/heads\//, ""), at: last.closed! });
  } else if (open.length) {
    const first = [...open].sort((a, b) => a.created.localeCompare(b.created))[0];
    parts.push({ key: "inReview", since: first.created, count: open.length });
  } else if (prs.length && !item.builds.length && !item.releases.length) return [{ key: "abandoned" }];
  if (merged.length && open.length) parts.push({ key: "inReview", since: open[0].created, count: open.length });

  const succeeded = reach.filter((entry) => entry.result === "succeeded");
  const failed = reach.filter((entry) => entry.result === "failed");
  if (succeeded.length) for (const entry of succeeded) parts.push({ key: "inEnvironment", name: entry.name, at: entry.at || "" });
  else {
    const builds = [...item.builds].sort((a, b) => (a.finished || "").localeCompare(b.finished || ""));
    const good = builds.find((build) => build.result === "succeeded");
    const bad = builds.filter((build) => build.result === "failed").pop();
    if (good) parts.push({ key: "built", at: good.finished || "" });
    else if (bad) parts.push({ key: "buildFailed", at: bad.finished || "" });
    else if (merged.length) parts.push({ key: "notBuilt" });
  }
  for (const entry of failed) parts.push({ key: "failedIn", name: entry.name, ...(entry.at ? { at: entry.at } : {}) });
  const production = knownEnvironments(item).find(isProduction);
  if (production && !succeeded.some((entry) => isProduction(entry.name)) && !failed.some((entry) => isProduction(entry.name)))
    parts.push({ key: "notYetIn", name: production });
  return parts;
}

/** The environments as the grid's columns, in the order the changes first reached them. */
export function environmentColumns(items: readonly Pick<ItemDelivery, "builds" | "releases">[]): string[] {
  const first = new Map<string, { name: string; at: string }>();
  for (const item of items)
    for (const entry of reachOf(item)) {
      const key = entry.name.toLowerCase();
      const at = entry.at || "9";
      const known = first.get(key);
      if (!known || at < known.at) first.set(key, { name: known?.name || entry.name, at });
    }
  // Production last, whatever its date, so the grid reads left to right towards it.
  return [...first.values()]
    .sort((a, b) => Number(isProduction(a.name)) - Number(isProduction(b.name)) || a.at.localeCompare(b.at))
    .map((entry) => entry.name);
}

/** Release links name the release after the project: ".../ReleaseEnvironment/<project>:<release>:<environment>". */
export function releaseIdOf(url: string): number | undefined {
  let decoded = url;
  try {
    decoded = decodeURIComponent(url);
  } catch {
    // keep the raw address
  }
  const match = /vstfs:\/\/\/ReleaseManagement\/(Release|ReleaseEnvironment)\/([^/?#]+)/i.exec(decoded);
  if (!match) return undefined;
  const parts = match[2].split(":");
  const id = Number(parts.length > 1 ? parts[1] : parts[0]);
  return Number.isSafeInteger(id) && id > 0 ? id : undefined;
}
