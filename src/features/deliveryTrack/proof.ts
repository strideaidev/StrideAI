// Turns what Azure DevOps holds about one work item (its fields, its history, its links, where its change was
// delivered) into the delivery track's proof per stage. Pure, so every rule is tested; loadTrack reads the records.
import type { Reach } from "./delivered";
import { artifactIds, hasText, Proof, Relation, StageId, testCaseIds, TrackItem, UnknownReason } from "./track";

export const DESCRIPTION = "System.Description";
export const CRITERIA = "Microsoft.VSTS.Common.AcceptanceCriteria";
export const REPRO = "Microsoft.VSTS.TCM.ReproSteps";
const STATE = "System.State";
const BOARD_COLUMN = "System.BoardColumn";
const STATE_CHANGE_DATE = "Microsoft.VSTS.Common.StateChangeDate";

/** One revision of a work item, as its updates list it. */
export interface Revision {
  /** The first revision: the item was created with these values. */
  created?: boolean;
  by?: string;
  at?: string;
  fields?: Record<string, { oldValue?: unknown; newValue?: unknown }>;
  added?: Relation[];
}

/** A pull request as the delivery reader returns it. */
export interface PrFact {
  id: number;
  title: string;
  status: "active" | "completed" | "abandoned";
  draft?: boolean;
  target: string;
  created: string;
  closed?: string;
  url?: string;
}

export interface ItemFacts {
  id: number;
  type: string;
  category: string;
  fields: Record<string, unknown>;
  relations?: Relation[];
  /** Its revisions oldest first, or undefined when the history couldn't be read. */
  history?: History;
  /** The state category of a state of this item's type. */
  categoryOf: (state: string) => string;
  /** The process's size field, when it has one. */
  sizeField?: string;
  /** Linked test cases that could be read: their title and state category. */
  testCases?: ReadonlyMap<number, { title: string; category: string }>;
  /** Where its change went, from the delivery reader; deployments lists every successful one, not one per environment. */
  delivery?: { pullRequests: PrFact[]; reach: Reach[]; deployments?: { at?: string }[] };
  /** A linked pull request, build or release couldn't be read with this person's access. */
  deliveryUnread?: boolean;
}

const lower = (value: unknown) => String(value ?? "").toLowerCase();
const when = (revision: Revision | undefined) => ({
  ...(revision?.by ? { by: revision.by } : {}),
  ...(revision?.at ? { at: revision.at } : {}),
});

/** The last revision that wrote this field with text in it: who wrote what it says now, and when. */
function lastWrite(history: readonly Revision[] | undefined, field: string, minimum = 10): Revision | undefined {
  if (!history) return undefined;
  for (let index = history.length - 1; index >= 0; index--) {
    const change = history[index].fields?.[field];
    if (change && "newValue" in change && hasText(change.newValue, minimum)) return history[index];
  }
  return undefined;
}

/** The last revision that changed this field at all. */
function lastChange(history: readonly Revision[] | undefined, field: string): Revision | undefined {
  if (!history) return undefined;
  for (let index = history.length - 1; index >= 0; index--) if (history[index].fields?.[field]) return history[index];
  return undefined;
}

/** The revision that added a link whose address passes the test. */
function linkAdded(history: readonly Revision[] | undefined, test: (relation: Relation) => boolean): Revision | undefined {
  return history?.find((revision) => (revision.added || []).some(test));
}

/** Revisions that moved the item into a state of one of these categories, oldest first. */
function movesInto(history: readonly Revision[] | undefined, categories: readonly string[], categoryOf: (state: string) => string) {
  const wanted = new Set(categories.map(lower));
  return (history || [])
    .map((revision) => ({ revision, state: revision.fields?.[STATE]?.newValue }))
    .filter((entry) => typeof entry.state === "string" && wanted.has(lower(categoryOf(entry.state as string))))
    .map((entry) => ({ ...entry, state: entry.state as string }));
}

/** A history that stopped at the page limit: its newest changes may be missing. */
export type History = Revision[] & { truncated?: boolean };

/**
 * The item's state now and when it was set: from the history's last state change, or the process's state change date
 * field when the history was cut short. Left out when neither can say.
 */
export function stateSince(fields: Record<string, unknown>, history?: History): { state?: string; stateAt?: string } {
  const state = typeof fields[STATE] === "string" ? (fields[STATE] as string) : "";
  const field = typeof fields[STATE_CHANGE_DATE] === "string" ? (fields[STATE_CHANGE_DATE] as string) : undefined;
  const at = history && !history.truncated ? lastChange(history, STATE)?.at || field : field;
  return { ...(state ? { state } : {}), ...(at ? { stateAt: at } : {}) };
}

/** Shaped: the root's description (or a bug's repro steps) has real text, with who wrote it and when. */
export function shapedProof(fields: Record<string, unknown>, history?: readonly Revision[], id?: number): Proof[] {
  const field = hasText(fields[DESCRIPTION], 30) ? DESCRIPTION : hasText(fields[REPRO], 30) ? REPRO : undefined;
  if (!field) return [];
  return [
    {
      key: "field",
      field: field === DESCRIPTION ? "description" : "repro",
      ...(id ? { item: id } : {}),
      ...when(lastWrite(history, field, 30)),
    },
  ];
}

/**
 * When the item's latest change first reached an environment: the first successful deployment at or after its last
 * merge, from every deployment (not one per environment, which would hide a later one to the same place). "notDeployed"
 * when it was merged and nothing deployed it since; undefined when nothing was merged, so there is no change to date.
 */
export function changeDeployedAt(delivery: ItemFacts["delivery"]): string | "notDeployed" | undefined {
  if (!delivery) return undefined;
  const merged = delivery.pullRequests
    .filter((pr) => pr.status === "completed" && pr.closed)
    .reduce<string>((latest, pr) => (pr.closed! > latest ? pr.closed! : latest), "");
  if (!merged) return undefined;
  const deployments = delivery.deployments || delivery.reach.filter((entry) => entry.result === "succeeded");
  const first = deployments
    .filter((entry) => entry.at && entry.at >= merged)
    .reduce<string | undefined>((earliest, entry) => (!earliest || entry.at! < earliest ? entry.at : earliest), undefined);
  return first || "notDeployed";
}

export function itemProof(facts: ItemFacts): TrackItem {
  const { id, history, fields } = facts;
  const item = { item: id };
  const proof: Partial<Record<StageId, Proof[]>> = {};
  const unknown: Partial<Record<StageId, UnknownReason>> = {};
  const set = (stage: StageId, records: Proof[]) => {
    if (records.length) proof[stage] = records;
  };

  // Refined: acceptance criteria, or a bug's repro steps when it has none of its own.
  const bug = lower(facts.type) === "bug";
  const criteria = hasText(fields[CRITERIA]) ? CRITERIA : bug && hasText(fields[REPRO]) ? REPRO : undefined;
  if (criteria)
    set("refined", [{ key: "field", field: criteria === CRITERIA ? "criteria" : "repro", ...item, ...when(lastWrite(history, criteria)) }]);

  // Estimated: the process's size field is set above zero.
  if (!facts.sizeField) unknown.estimated = "noSizeField";
  else {
    const size = Number(fields[facts.sizeField]);
    if (Number.isFinite(size) && size > 0)
      set("estimated", [{ key: "size", value: size, ...item, ...when(lastChange(history, facts.sizeField)) }]);
  }

  // Tests ready: test cases linked with Tested By that could be read and aren't removed. Links to cases that couldn't
  // be read leave the stage unknown when nothing else proves it.
  const cases = testCaseIds(facts.relations);
  set(
    "testsReady",
    cases
      .filter((caseId) => facts.testCases?.has(caseId) && lower(facts.testCases.get(caseId)!.category) !== "removed")
      .map((caseId) => {
        const title = facts.testCases?.get(caseId)?.title;
        const added = linkAdded(history, (relation) => new RegExp(`/workitems/${caseId}$`, "i").test(relation.url));
        return { key: "testCase" as const, id: caseId, ...(title ? { title } : {}), ...item, ...when(added) };
      }),
  );
  if (!proof.testsReady && cases.some((caseId) => !facts.testCases?.has(caseId))) unknown.testsReady = "access";

  // In progress: the history shows the move into an in-progress or resolved state (or the item was created in one).
  // A linked branch, commit or pull request is shown with it, but never proves it: the state has to move.
  const links = artifactIds(facts.relations);
  const started: Proof[] = [];
  const signs: Proof[] = [];
  const firstMove = movesInto(history, ["InProgress", "Resolved"], facts.categoryOf)[0];
  if (firstMove) started.push(movedProof(firstMove, id));
  for (const name of links.branches)
    signs.push({
      key: "branch",
      name,
      ...item,
      ...when(linkAdded(history, (relation) => decodeSafe(relation.url).endsWith(`GB${name}`))),
    });
  for (const commit of links.commits)
    signs.push({
      key: "commit",
      id: commit.slice(0, 8),
      ...item,
      ...when(linkAdded(history, (relation) => lower(decodeSafe(relation.url)).endsWith(commit))),
    });
  const prs = facts.delivery?.pullRequests || [];
  for (const pr of [...prs].sort((a, b) => a.created.localeCompare(b.created)).slice(0, 1)) signs.push(prProof(pr, id));
  // A linked pull request whose details can't be read is still shown.
  if (!prs.length)
    for (const prId of links.pullRequests.slice(0, 1))
      signs.push({
        key: "prLinked",
        id: prId,
        ...item,
        ...when(linkAdded(history, (relation) => new RegExp(`/${prId}$`).test(decodeSafe(relation.url)))),
      });
  set("inProgress", started);
  const startedNow = ["inprogress", "resolved", "completed"].includes(lower(facts.category));
  if (!proof.inProgress && !history && startedNow) unknown.inProgress = "history";

  // In review: a pull request that is open for review (not a draft) or completed. Abandoned ones don't count.
  set(
    "inReview",
    prs.filter((pr) => pr.status === "completed" || (pr.status === "active" && !pr.draft)).map((pr) => prProof(pr, id)),
  );
  if (!proof.inReview && facts.deliveryUnread) unknown.inReview = "access";

  // Deployed: a deployment stage or release environment that succeeded with this change in it.
  set(
    "deployed",
    (facts.delivery?.reach || [])
      .filter((entry) => entry.result === "succeeded")
      .map((entry) => ({
        key: "deploy" as const,
        environment: entry.name,
        source: entry.source,
        ...item,
        ...(entry.at ? { at: entry.at } : {}),
        ...(entry.url ? { url: entry.url } : {}),
      })),
  );
  if (!proof.deployed && facts.deliveryUnread) unknown.deployed = "access";

  // Done: the item is done now, with the move into that state from its history.
  if (lower(facts.category) === "completed") {
    // Only a recorded move (or creation) in that state proves it; without one in the history it can't be told.
    const moves = movesInto(history, ["Completed"], facts.categoryOf);
    const last = moves[moves.length - 1];
    if (last) set("done", [movedProof(last, id)]);
    else unknown.done = "history";
  }

  // Delivery counts only once the state shows the work started. Until then what was found is held: shown, not counted.
  const held: Partial<Record<StageId, Proof[]>> = {};
  const context: Partial<Record<StageId, Proof[]>> = {};
  if (!startedNow) {
    // Also a start in the history when the item went back to its first state since: it isn't started now.
    const found = [...(proof.inProgress || []), ...signs];
    if (found.length) held.inProgress = found;
    delete proof.inProgress;
    delete unknown.inProgress;
    for (const stage of ["inReview", "deployed"] as const) {
      if (proof[stage]) held[stage] = proof[stage];
      delete proof[stage];
      delete unknown[stage];
    }
  } else if (signs.length) context.inProgress = signs;

  const column = typeof fields[BOARD_COLUMN] === "string" ? (fields[BOARD_COLUMN] as string) : "";
  const deployedAt = changeDeployedAt(facts.delivery);
  return {
    id,
    category: facts.category,
    proof,
    ...(Object.keys(unknown).length ? { unknown } : {}),
    ...(column ? { board: { key: "board", column, ...item, ...when(lastChange(history, BOARD_COLUMN)) } } : {}),
    ...(cases.length ? { testCaseIds: cases } : {}),
    ...stateSince(fields, history),
    started: startedNow,
    ...(Object.keys(held).length ? { held } : {}),
    ...(Object.keys(context).length ? { context } : {}),
    ...(deployedAt ? { changeDeployedAt: deployedAt } : {}),
  };
}

/** A move into a state, or the state the item was created in. */
function movedProof(move: { revision: Revision; state: string }, item: number): Proof {
  return { key: "moved", state: move.state, ...(move.revision.created ? { created: true } : {}), item, ...when(move.revision) };
}

function prProof(pr: PrFact, item: number): Proof {
  return {
    key: "pr",
    id: pr.id,
    title: pr.title,
    status: pr.status,
    ...(pr.draft ? { draft: true } : {}),
    target: pr.target,
    item,
    at: pr.status === "completed" && pr.closed ? pr.closed : pr.created,
    ...(pr.url ? { url: pr.url } : {}),
  };
}

function decodeSafe(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
