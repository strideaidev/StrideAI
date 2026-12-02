// The delivery track: where a Story, Feature or Epic stands on the way from an idea to done. A stage is reached only
// when Azure DevOps holds a record of it (a field someone wrote, a state change in the history, a linked test case,
// branch, commit or pull request, a deployment that succeeded, a passed test result), and each stage carries that
// proof: what, who, when and a link. What can't be read stays unknown; nothing is guessed from the current state.
// Pure, so every rule is tested; the loader reads the records and the strip only shows this.

export const STAGES = ["shaped", "refined", "estimated", "testsReady", "inProgress", "inReview", "deployed", "tested", "done"] as const;
export type StageId = (typeof STAGES)[number];
/** Ready to start: what the item holds before work begins. */
export const READY_STAGES: readonly StageId[] = ["shaped", "refined", "estimated", "testsReady"];
/** Delivery: counts only once the item's state shows the work started. */
export const DELIVERY_STAGES: readonly StageId[] = ["inProgress", "inReview", "deployed", "tested", "done"];

/** done: every item has proof; partial: some have; open: none has; unknown: it can't be read or told here. */
export type StageStatus = "done" | "partial" | "open" | "unknown";

/** Why a stage is unknown: no access to what proves it, no size field in the process, test results unread, or the
 * item's history unread or without the record. */
export type UnknownReason = "access" | "noSizeField" | "tests" | "history";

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
    | { key: "prLinked"; id: number }
    | { key: "deploy"; environment: string; source: string }
    | { key: "tests"; passed: number; total: number; runs: { id: number; url?: string }[] }
    | { key: "staleTests"; count: number; since?: string }
    | { key: "undatedTests"; count: number }
    | { key: "heldTests"; count: number }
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
  /** Its state now and when it was set. */
  state?: string;
  stateAt?: string;
  /** Its state shows the work started (in progress, resolved or done). Delivery stages count only then. */
  started?: boolean;
  /** Records found that don't count: a branch, commit or pull request, or a deployment, while the state hasn't moved. */
  held?: Partial<Record<StageId, Proof[]>>;
  /** Records shown with a stage that aren't proof of it, such as a linked branch while the state hasn't moved. */
  context?: Partial<Record<StageId, Proof[]>>;
  /** Test cases linked to it with Tested By, to match test points to it. */
  testCaseIds?: number[];
  /**
   * When its latest change first reached an environment: a pass before that tested an older change. "notDeployed" when
   * its latest change was merged and not deployed since, so no pass can have tested it there yet.
   */
  changeDeployedAt?: string;
}

export interface TestPointProof {
  /** The test point, to find its own result in its latest run. */
  pointId?: number;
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
  root: { id: number; category: string; proof: Proof[]; state?: string; stateAt?: string };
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
  /** Records found that don't count because the work item's state hasn't moved. */
  held?: Proof[];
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
  /** Where the item stands by its state: not started, work started, or done. */
  phase: "notStarted" | "started" | "done";
  /** The root's state now and since when. */
  state?: string;
  stateAt?: string;
  /** For a Feature or Epic: how many Stories and Bugs started, of how many. */
  started?: { count: number; total: number };
  /** Items whose work was found (a branch, pull request, deployment or test pass) while their state hasn't moved. */
  heldItems?: number[];
}

const MISSING_SHOWN = 5;
export const NOT_DEPLOYED = "notDeployed";
const finished = (item: Pick<TrackItem, "category">) => item.category.toLowerCase() === "completed";
/** The item's state shows the work started: as the loader marks it, or from its state category. */
const isStarted = (item: Pick<TrackItem, "category" | "started">) =>
  item.started ?? ["inprogress", "resolved", "completed"].includes(item.category.toLowerCase());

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

/**
 * Every item counts in the total, also the ones that can't be told: a stage is done only when every item is proven.
 * Items that can't be told make it partial when some are proven, and unknown when none is and none is known missing.
 */
function countStage(id: StageId, items: readonly TrackItem[]): Stage {
  const base = { id, done: 0, total: items.length, missing: [] as number[], proofs: [] as Proof[] };
  if (!items.length) return { ...base, status: "open" };
  const proven = items.filter((item) => item.proof[id]?.length);
  const unknown = items.filter((item) => !item.proof[id]?.length && item.unknown?.[id]);
  const missing = items.filter((item) => !item.proof[id]?.length && !item.unknown?.[id]).map((item) => item.id);
  const status: StageStatus = proven.length === items.length ? "done" : proven.length ? "partial" : missing.length ? "open" : "unknown";
  return {
    ...base,
    status,
    done: proven.length,
    missing: missing.slice(0, MISSING_SHOWN),
    proofs: proven.flatMap((item) => item.proof[id]!),
    ...(unknown.length ? { reason: unknown[0].unknown![id] } : {}),
    ...withExtras(id, items),
  };
}

/** The records shown with a stage that aren't counted: held while the state hasn't moved, and context. */
function withExtras(id: StageId, items: readonly TrackItem[]): Pick<Stage, "held" | "context"> {
  const held = items.flatMap((item) => item.held?.[id] || []);
  const context = items.flatMap((item) => item.context?.[id] || []);
  return { ...(held.length ? { held } : {}), ...(context.length ? { context } : {}) };
}

/**
 * Tested: the test points' latest results passed, and after the latest change of the item they test reached an
 * environment. A pass before that tested an older change (stale), and a pass while the latest change isn't deployed
 * can't have tested it there (stale too). A pass with no date can't be placed against the deployment (undated); both
 * are shown, neither counts. With no merge to date against, a pass counts.
 */
function testedStage(tests: TrackTests | undefined, items: readonly TrackItem[]): Stage {
  const base = { id: "tested" as const, done: 0, total: 0, missing: [] as number[], proofs: [] as Proof[] };
  if (!tests) return { ...base, status: "unknown", reason: "tests" };
  const points = tests.points;
  if (!points.length) return { ...base, status: "open" };
  // Per test case, the strictest cutoff among the items it tests: not deployed beats any date, a later date an earlier.
  const since = new Map<number, string>();
  for (const item of items)
    if (item.changeDeployedAt)
      for (const id of item.testCaseIds || []) {
        const known = since.get(id);
        const cutoff = item.changeDeployedAt;
        if (!known || cutoff === NOT_DEPLOYED || (known !== NOT_DEPLOYED && cutoff > known)) since.set(id, cutoff);
      }
  // Test cases that belong only to items whose state hasn't moved: their passes are found but don't count yet.
  const owners = new Map<number, boolean>();
  for (const item of items) for (const id of item.testCaseIds || []) owners.set(id, owners.get(id) || false || isStarted(item));
  const fresh: TestPointProof[] = [];
  const stale: { since?: string }[] = [];
  let undated = 0;
  let held = 0;
  // A test case linked another way (Related, child, Tests) has no owner here: it counts only when every item started,
  // or for a Story or Bug, when it did.
  const everyStarted = items.every(isStarted);
  for (const point of points) {
    if (!point.passed) continue;
    if (owners.get(point.testCaseId) === false || (!owners.has(point.testCaseId) && !everyStarted)) {
      held++;
      continue;
    }
    const after = since.get(point.testCaseId);
    if (!after) fresh.push(point);
    else if (after === NOT_DEPLOYED) stale.push({});
    else if (!point.at) undated++;
    else if (point.at >= after) fresh.push(point);
    else stale.push({ since: after });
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
  // Passes from before the deployment (with its date), and passes while the latest change isn't deployed (no date).
  const dated = stale.filter((entry) => entry.since).map((entry) => entry.since!);
  if (dated.length) proofs.push({ key: "staleTests", count: dated.length, since: dated.reduce((last, at) => (at > last ? at : last), "") });
  if (stale.length > dated.length) proofs.push({ key: "staleTests", count: stale.length - dated.length });
  if (undated) proofs.push({ key: "undatedTests", count: undated });
  const heldProofs: Proof[] = held ? [{ key: "heldTests", count: held }] : [];
  return {
    ...base,
    status: fresh.length === points.length ? "done" : fresh.length ? "partial" : "open",
    done: fresh.length,
    total: points.length,
    proofs,
    ...(heldProofs.length ? { held: heldProofs } : {}),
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
    board.length ? { ...inProgress, context: [...(inProgress.context || []), ...board] } : inProgress,
    countStage("inReview", items),
    countStage("deployed", items),
    testedStage(input.tests, items),
    countStage("done", items),
  ];
  // A Feature with nothing below it isn't refined yet: it needs its Stories, which Break down writes.
  if (input.level === "portfolio" && !items.length) stages[1] = { ...stages[1], status: "open" };

  const closed = finished(input.root) || stages[8].status === "done";
  const startedItems = items.filter(isStarted);
  const heldItems = items
    .filter((item) => !isStarted(item) && (Object.values(item.held || {}).some((records) => records?.length) || heldTestsOf(item, input)))
    .map((item) => item.id);
  const where: Pick<Track, "phase" | "state" | "stateAt" | "started" | "heldItems"> = {
    phase: closed ? "done" : startedItems.length ? "started" : "notStarted",
    ...(input.root.state ? { state: input.root.state } : {}),
    ...(input.root.stateAt ? { stateAt: input.root.stateAt } : {}),
    ...(input.level === "portfolio" ? { started: { count: startedItems.length, total: items.length } } : {}),
    ...(heldItems.length ? { heldItems } : {}),
  };
  if (closed) {
    const gaps = stages
      .filter((stage) => stage.id !== "done" && (stage.status === "open" || stage.status === "partial"))
      .map((stage) => stage.id);
    return { stages, ...where, ...(gaps.length ? { gaps } : {}) };
  }
  const lastDone = stages.reduce((index, stage, at) => (stage.status === "done" ? at : index), -1);
  const pending = (stage: Stage) => stage.status === "open" || stage.status === "partial";
  const next = stages.slice(lastDone + 1).find(pending) || stages.find(pending);
  if (!next) return { stages, ...where };
  const action = ACTIONS[input.level][next.id];
  // Break down only helps a Feature with no Stories yet; with Stories missing criteria, the strip lists them instead.
  const fits = !(input.level === "portfolio" && next.id === "refined" && items.length);
  return { stages, ...where, next: next.id, ...(action && fits ? { action } : {}) };
}

/** A passed test point of this item's test cases while its state hasn't moved. */
function heldTestsOf(item: TrackItem, input: TrackInput): boolean {
  const cases = new Set(item.testCaseIds || []);
  return !!input.tests?.points.some((point) => point.passed && cases.has(point.testCaseId));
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
