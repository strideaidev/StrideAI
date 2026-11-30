// The delivery track: where a Story, Feature or Epic stands on the way from an idea to done, worked out in code from
// the item itself (description, acceptance criteria, size, Tested By links, linked pull requests and builds, state)
// and from its test results. Pure, so every rule is tested; the loader reads the data and the strip only shows this.

export const STAGES = ["shaped", "refined", "estimated", "testsReady", "inProgress", "inReview", "deployed", "tested", "done"] as const;
export type StageId = (typeof STAGES)[number];

/** done: every item has reached it; partial: some have; open: none has; unknown: it can't be told from the data. */
export type StageStatus = "done" | "partial" | "open" | "unknown";

export interface TrackItem {
  id: number;
  /** Proposed, InProgress, Resolved, Completed or Removed. */
  category: string;
  hasCriteria: boolean;
  /** Undefined when the process has no size field, so Estimated can't be told. */
  sized?: boolean;
  /** Test cases linked with Tested By. */
  tests: number;
  /** Linked pull requests, open or completed. */
  pullRequests: number;
  /** Linked builds that succeeded, and links to a release or deployment. */
  deployments: number;
}

export interface TrackTests {
  /** Test points, not counting Not applicable. */
  total: number;
  passed: number;
}

export interface TrackInput {
  level: "requirement" | "portfolio";
  root: { id: number; category: string; hasDescription: boolean };
  /** The item itself for a Story; the Stories and Bugs below it for a Feature or Epic. */
  items: TrackItem[];
  /** The test points' outcomes, when they could be read. */
  tests?: TrackTests;
}

export interface Stage {
  id: StageId;
  status: StageStatus;
  /** How many items reached it, out of how many; test points for Tested. */
  done: number;
  total: number;
  /** Items that haven't reached it yet, the first few. */
  missing: number[];
}

export interface Track {
  stages: Stage[];
  /** The first stage still open, unless the item is done. */
  next?: StageId;
  /** The Studio action that does the next step, when there is one for this level. */
  action?: string;
}

const MISSING_SHOWN = 5;
const STARTED = new Set(["inprogress", "resolved", "completed"]);
const finished = (item: Pick<TrackItem, "category">) => item.category.toLowerCase() === "completed";

/** Text with its HTML tags and spaces removed, to tell an empty or placeholder field from a written one. */
export function hasText(value: unknown, minimum = 10): boolean {
  if (typeof value !== "string") return false;
  const text = value
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  return text.length >= minimum;
}

function countStage(id: StageId, items: readonly TrackItem[], reached: (item: TrackItem) => boolean | undefined): Stage {
  const known = items.filter((item) => reached(item) !== undefined);
  if (!items.length || !known.length) return { id, status: items.length ? "unknown" : "open", done: 0, total: items.length, missing: [] };
  const done = known.filter((item) => reached(item));
  const missing = known.filter((item) => !reached(item)).map((item) => item.id);
  return {
    id,
    status: done.length === known.length ? "done" : done.length ? "partial" : "open",
    done: done.length,
    total: known.length,
    missing: missing.slice(0, MISSING_SHOWN),
  };
}

function testedStage(tests: TrackTests | undefined): Stage {
  if (!tests) return { id: "tested", status: "unknown", done: 0, total: 0, missing: [] };
  const status: StageStatus = tests.total && tests.passed >= tests.total ? "done" : tests.passed ? "partial" : "open";
  return { id: "tested", status, done: Math.min(tests.passed, tests.total), total: tests.total, missing: [] };
}

/** The Studio action for each stage's next step, by level; none where the step is people's work. */
const ACTIONS: Record<TrackInput["level"], Partial<Record<StageId, string>>> = {
  requirement: {
    shaped: "improve",
    refined: "criteria",
    estimated: "estimate",
    testsReady: "tests",
    inProgress: "codeImpact",
    tested: "runTests",
    done: "testReport",
  },
  portfolio: {
    shaped: "improve",
    refined: "breakdown",
    testsReady: "tests",
    inProgress: "codeImpact",
    tested: "runTests",
    done: "testReport",
  },
};

export function deliveryTrack(input: TrackInput): Track {
  const items = input.items.filter((item) => item.category.toLowerCase() !== "removed");
  const shaped: Stage = {
    id: "shaped",
    status: input.root.hasDescription ? "done" : "open",
    done: input.root.hasDescription ? 1 : 0,
    total: 1,
    missing: input.root.hasDescription ? [] : [input.root.id],
  };
  const stages: Stage[] = [
    shaped,
    countStage("refined", items, (item) => item.hasCriteria),
    countStage("estimated", items, (item) => item.sized),
    countStage("testsReady", items, (item) => item.tests > 0),
    countStage("inProgress", items, (item) => STARTED.has(item.category.toLowerCase())),
    countStage("inReview", items, (item) => item.pullRequests > 0 || item.category.toLowerCase() === "resolved" || finished(item)),
    countStage("deployed", items, (item) => item.deployments > 0 || finished(item)),
    testedStage(input.tests),
    countStage("done", items, finished),
  ];
  // A Feature with nothing below it isn't refined yet: it needs its Stories, which Break down writes.
  if (input.level === "portfolio" && !items.length) stages[1] = { ...stages[1], status: "open" };
  if (finished(input.root)) return { stages };
  const next = stages.find((stage) => stage.status === "open" || stage.status === "partial");
  if (!next) return { stages };
  const action = ACTIONS[input.level][next.id];
  // Break down only helps a Feature with no Stories yet; with Stories missing criteria, the strip lists them instead.
  const fits = !(input.level === "portfolio" && next.id === "refined" && items.length);
  return { stages, next: next.id, ...(action && fits ? { action } : {}) };
}

// ---- Reading the links of a work item ----

export interface Relation {
  rel: string;
  url: string;
}

const TESTED_BY = "microsoft.vsts.common.testedby-forward";

export function testLinks(relations: readonly Relation[] = []): number {
  return relations.filter((relation) => relation.rel.toLowerCase() === TESTED_BY).length;
}

/** The ids of pull requests and builds, and how many release or deployment links, among an item's artifact links. */
export function artifactIds(relations: readonly Relation[] = []): { pullRequests: number[]; builds: number[]; releases: number } {
  const pullRequests = new Set<number>();
  const builds = new Set<number>();
  let releases = 0;
  for (const relation of relations) {
    if (relation.rel !== "ArtifactLink") continue;
    const url = safeDecode(relation.url);
    const pr = /vstfs:\/\/\/Git\/PullRequestId\/(?:[^/]+\/){2}(\d+)/i.exec(url);
    const build = /vstfs:\/\/\/Build\/Build\/(\d+)/i.exec(url);
    if (pr) pullRequests.add(Number(pr[1]));
    else if (build) builds.add(Number(build[1]));
    else if (/vstfs:\/\/\/ReleaseManagement\//i.test(url)) releases++;
  }
  return { pullRequests: [...pullRequests], builds: [...builds], releases };
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
