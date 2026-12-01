// The delivery track: where a Story, Feature or Epic stands on the way from an idea to done. A stage is reached only
// when Azure DevOps holds a record of it (a field someone wrote, a state change in the history, a linked test case,
// branch, commit or pull request, a deployment that succeeded, a passed test result), and each stage carries that
// proof: what, who, when and a link. What can't be read stays unknown; nothing is guessed from the current state.
// Pure, so every rule is tested; the loader reads the records and the strip only shows this.

export const STAGES = ["shaped", "refined", "estimated", "testsReady", "inProgress", "inReview", "deployed", "tested", "done"] as const;
export type StageId = (typeof STAGES)[number];

/** done: every item has proof; partial: some have; open: none has; unknown: it can't be read or told here. */
export type StageStatus = "done" | "partial" | "open" | "unknown";

/** Why a stage is unknown: no access to what proves it, no size field in the process, or test results unread. */
export type UnknownReason = "access" | "noSizeField" | "tests";

interface ProofBase {
  /** The work item the record belongs to. */
  item?: number;
  by?: string;
  /** When it happened (ISO). */
  at?: string;
  url?: string;
}

/** One record that proves a stage. */
export type Proof = ProofBase &
  (
    | { key: "field"; field: "description" | "repro" | "criteria" }
    | { key: "size"; value: number }
    | { key: "testCase"; id: number; title?: string }
    | { key: "moved"; state: string; created?: boolean }
    | { key: "branch"; name: string }
    | { key: "commit"; id: string }
    | { key: "pr"; id: number; title: string; status: "active" | "completed" | "abandoned"; draft?: boolean; target: string }
    | { key: "deploy"; environment: string; source: string }
    | { key: "tests"; passed: number; total: number; runs: { id: number; url?: string }[] }
    | { key: "staleTests"; count: number; since: string }
    | { key: "board"; column: string }
  );

export interface TrackItem {
  id: number;
  /** Proposed, InProgress, Resolved, Completed or Removed. */
  category: string;
  /** The records per stage; a stage with none has no proof for this item. */
  proof: Partial<Record<StageId, Proof[]>>;
  /** Stages that can't be told for this item, and why. */
  unknown?: Partial<Record<StageId, UnknownReason>>;
  /** Its board column now: context under In progress, never proof on its own. */
  board?: Proof;
  /** Test cases linked to it with Tested By, to match test points to it. */
  testCaseIds?: number[];
  /** When its latest change first reached an environment: a pass before that tested an older change. */
  changeDeployedAt?: string;
}

export interface TestPointProof {
  testCaseId: number;
  passed: boolean;
  runId?: number;
  runUrl?: string;
  /** When its latest result was recorded (ISO), when known. */
  at?: string;
}

export interface TrackTests {
  /** The test points, not counting Not applicable. */
  points: TestPointProof[];
}

export interface TrackInput {
  level: "requirement" | "portfolio";
  root: { id: number; category: string; proof: Proof[] };
  /** The item itself for a Story; the Stories and Bugs below it for a Feature or Epic. */
  items: TrackItem[];
  /** The test points with their latest results, when they could be read. */
  tests?: TrackTests;
}

export interface Stage {
  id: StageId;
  status: StageStatus;
  /** How many items have proof, out of how many; test points for Tested. */
  done: number;
  total: number;
  /** Items without proof yet, the first few. */
  missing: number[];
  /** The records behind it. */
  proofs: Proof[];
  /** Context that isn't proof, such as the board column. */
  context?: Proof[];
  reason?: UnknownReason;
}

export interface Track {
  stages: Stage[];
  /** The first stage without proof after the last proven one, unless the item is done. */
  next?: StageId;
  /** The Studio action that does the next step, when there is one for this level. */
  action?: string;
  /** Stages with no proof although the work is done: closed without a deployment record, for example. */
  gaps?: StageId[];
}

const MISSING_SHOWN = 5;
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

function countStage(id: StageId, items: readonly TrackItem[]): Stage {
  const base = { id, done: 0, total: items.length, missing: [] as number[], proofs: [] as Proof[] };
  if (!items.length) return { ...base, status: "open" };
  const known = items.filter((item) => !item.unknown?.[id]);
  if (!known.length) return { ...base, status: "unknown", reason: items[0].unknown![id] };
  const proven = known.filter((item) => item.proof[id]?.length);
  const missing = known.filter((item) => !item.proof[id]?.length).map((item) => item.id);
  return {
    ...base,
    status: proven.length === known.length ? "done" : proven.length ? "partial" : "open",
    done: proven.length,
    total: known.length,
    missing: missing.slice(0, MISSING_SHOWN),
    proofs: proven.flatMap((item) => item.proof[id]!),
  };
}

/**
 * Tested: the test points' latest results passed, and (when the change was deployed) after the item's latest change
 * reached an environment. A pass recorded before that tested an older change, so it doesn't count and is shown.
 */
function testedStage(tests: TrackTests | undefined, items: readonly TrackItem[]): Stage {
  const base = { id: "tested" as const, done: 0, total: 0, missing: [] as number[], proofs: [] as Proof[] };
  if (!tests) return { ...base, status: "unknown", reason: "tests" };
  const points = tests.points;
  if (!points.length) return { ...base, status: "open" };
  const since = new Map<number, string>();
  for (const item of items)
    if (item.changeDeployedAt)
      for (const id of item.testCaseIds || []) {
        const known = since.get(id);
        if (!known || item.changeDeployedAt > known) since.set(id, item.changeDeployedAt);
      }
  const fresh: TestPointProof[] = [];
  const stale: { since: string }[] = [];
  for (const point of points) {
    if (!point.passed) continue;
    const after = since.get(point.testCaseId);
    if (after && !(point.at && point.at >= after)) stale.push({ since: after });
    else fresh.push(point);
  }
  const runs = new Map<number, { id: number; url?: string }>();
  for (const point of fresh) if (point.runId) runs.set(point.runId, { id: point.runId, ...(point.runUrl ? { url: point.runUrl } : {}) });
  const last = fresh.reduce<string | undefined>(
    (latest, point) => (point.at && (!latest || point.at > latest) ? point.at : latest),
    undefined,
  );
  const proofs: Proof[] = [];
  if (fresh.length)
    proofs.push({ key: "tests", passed: fresh.length, total: points.length, runs: [...runs.values()], ...(last ? { at: last } : {}) });
  if (stale.length)
    proofs.push({
      key: "staleTests",
      count: stale.length,
      since: stale.reduce((latest, entry) => (entry.since > latest ? entry.since : latest), ""),
    });
  return {
    ...base,
    status: fresh.length === points.length ? "done" : fresh.length ? "partial" : "open",
    done: fresh.length,
    total: points.length,
    proofs,
  };
}

/** The Studio action for each stage's next step, by level; none where the step is people's work. */
const ACTIONS: Record<TrackInput["level"], Partial<Record<StageId, string>>> = {
  requirement: {
    shaped: "improve",
    refined: "criteria",
    estimated: "estimate",
    testsReady: "tests",
    inProgress: "implement",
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
  const shapedDone = input.root.proof.length > 0;
  const shaped: Stage = {
    id: "shaped",
    status: shapedDone ? "done" : "open",
    done: shapedDone ? 1 : 0,
    total: 1,
    missing: shapedDone ? [] : [input.root.id],
    proofs: input.root.proof,
  };
  const inProgress = countStage("inProgress", items);
  const board = items.map((item) => item.board).filter((entry): entry is Proof => !!entry);
  const stages: Stage[] = [
    shaped,
    countStage("refined", items),
    countStage("estimated", items),
    countStage("testsReady", items),
    board.length ? { ...inProgress, context: board } : inProgress,
    countStage("inReview", items),
    countStage("deployed", items),
    testedStage(input.tests, items),
    countStage("done", items),
  ];
  // A Feature with nothing below it isn't refined yet: it needs its Stories, which Break down writes.
  if (input.level === "portfolio" && !items.length) stages[1] = { ...stages[1], status: "open" };

  const closed = finished(input.root) || stages[8].status === "done";
  if (closed) {
    const gaps = stages
      .filter((stage) => stage.id !== "done" && (stage.status === "open" || stage.status === "partial"))
      .map((stage) => stage.id);
    return { stages, ...(gaps.length ? { gaps } : {}) };
  }
  const lastDone = stages.reduce((index, stage, at) => (stage.status === "done" ? at : index), -1);
  const pending = (stage: Stage) => stage.status === "open" || stage.status === "partial";
  const next = stages.slice(lastDone + 1).find(pending) || stages.find(pending);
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
  return testCaseIds(relations).length;
}

/** The ids of the test cases linked with Tested By. */
export function testCaseIds(relations: readonly Relation[] = []): number[] {
  return [
    ...new Set(
      relations
        .filter((relation) => relation.rel.toLowerCase() === TESTED_BY)
        .map((relation) => Number(/\/workitems\/(\d+)/i.exec(relation.url)?.[1]))
        .filter((id) => Number.isSafeInteger(id) && id > 0),
    ),
  ];
}

export interface ArtifactIds {
  pullRequests: number[];
  builds: number[];
  releases: number;
  /** Branch names linked from the Development section. */
  branches: string[];
  /** Commit ids linked from the Development section (Azure Repos or GitHub). */
  commits: string[];
}

/** The pull requests, builds, branches and commits among an item's artifact links, and how many release links. */
export function artifactIds(relations: readonly Relation[] = []): ArtifactIds {
  const pullRequests = new Set<number>();
  const builds = new Set<number>();
  const branches = new Set<string>();
  const commits = new Set<string>();
  let releases = 0;
  for (const relation of relations) {
    if (relation.rel !== "ArtifactLink") continue;
    const url = safeDecode(relation.url);
    const pr = /vstfs:\/\/\/Git\/PullRequestId\/(?:[^/]+\/){2}(\d+)/i.exec(url);
    const build = /vstfs:\/\/\/Build\/Build\/(\d+)/i.exec(url);
    const branch = /vstfs:\/\/\/Git\/Ref\/(?:[^/]+\/){2}GB(.+)$/i.exec(url);
    const commit = /vstfs:\/\/\/(?:Git|GitHub)\/Commit\/(?:[^/]+\/)+([0-9a-f]{7,40})$/i.exec(url);
    if (pr) pullRequests.add(Number(pr[1]));
    else if (build) builds.add(Number(build[1]));
    else if (branch) branches.add(branch[1]);
    else if (commit) commits.add(commit[1].toLowerCase());
    else if (/vstfs:\/\/\/ReleaseManagement\//i.test(url)) releases++;
  }
  return { pullRequests: [...pullRequests], builds: [...builds], releases, branches: [...branches], commits: [...commits] };
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
