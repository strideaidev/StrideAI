// Reads the records the delivery track needs for one Story, Feature or Epic: the item and (for a Feature or Epic) the
// Stories and Bugs below it with their links and history, the linked test cases, and where each change was delivered
// (the same reader as the Delivery card). Test points come from the box's Tests strip; their run dates are read here.
import {
  AdoProject,
  getFieldDefinitions,
  getWorkItem,
  getWorkItemsMany,
  getWorkItemsWithRelations,
  getWorkItemUpdates,
  listRunResultsWithBugs,
  listWorkItemTypes,
  personName,
  PointResult,
  testRunUrl,
  WorkItem,
  WorkItemUpdate,
} from "../../platform/ado";
import { mapLimit } from "../../lib/async";
import { guessCategory, POINT_FIELDS, RollupItem } from "../../lib/rollup";
import { History, itemProof, shapedProof, stateSince } from "./proof";
import { readDeliveries } from "./readDeliveries";
import { testCaseIds, TestPointProof, TrackInput } from "./track";

/** The most Stories and Bugs read below a Feature or Epic (each needs its history and deliveries). */
export const MAX_TRACK_ITEMS = 40;
/** Pages of 200 updates read per item. */
const MAX_UPDATE_PAGES = 5;
/** Test runs read for the dates of the latest results. */
const MAX_RUNS = 20;

export interface LoadedTrack {
  input: Omit<TrackInput, "tests">;
  /** More Stories and Bugs than were read. */
  capped: boolean;
}

/** All of an item's revisions, oldest first, as the proof rules read them; undefined when they can't be read. */
export async function readHistory(project: AdoProject, id: number): Promise<History | undefined> {
  try {
    const updates: WorkItemUpdate[] = [];
    let truncated = true;
    for (let page = 0; page < MAX_UPDATE_PAGES; page++) {
      const batch = await getWorkItemUpdates(project, id, page * 200);
      updates.push(...batch);
      if (batch.length < 200) {
        truncated = false;
        break;
      }
    }
    // The changed-date field holds when a change was made (revisedDate is when it was replaced by the next one). Link
    // changes are listed as separate updates of the same revision without it, so they take their revision's date.
    const dates = new Map<number, string>();
    for (const update of updates) {
      const changed = update.fields?.["System.ChangedDate"]?.newValue;
      if (typeof update.rev === "number" && typeof changed === "string" && !dates.has(update.rev)) dates.set(update.rev, changed);
    }
    const revisions: History = updates.map((update) => {
      const own = update.fields?.["System.ChangedDate"]?.newValue;
      const changed = typeof own === "string" ? own : typeof update.rev === "number" ? dates.get(update.rev) : undefined;
      const by = personName(update.fields?.["System.ChangedBy"]?.newValue) || update.revisedBy?.displayName;
      return {
        ...(update.fields?.["System.Id"]?.newValue !== undefined && update.fields["System.Id"].oldValue === undefined
          ? { created: true }
          : {}),
        ...(by ? { by } : {}),
        ...(typeof changed === "string" ? { at: changed } : {}),
        ...(update.fields ? { fields: update.fields } : {}),
        ...(update.relations?.added ? { added: update.relations.added } : {}),
      };
    });
    if (truncated) revisions.truncated = true;
    return revisions;
  } catch {
    return undefined;
  }
}

export async function loadTrack(
  project: AdoProject,
  rootId: number,
  level: TrackInput["level"],
  /** For a Feature or Epic: the Stories and Bugs below it. */
  below: readonly RollupItem[] = [],
): Promise<LoadedTrack> {
  const [root, types, definitions] = await Promise.all([
    getWorkItem(project, rootId),
    listWorkItemTypes(project).catch(() => []),
    getFieldDefinitions(project).catch(() => new Map<string, unknown>()),
  ]);
  const sizeField = POINT_FIELDS.find((field) => definitions.has(field.toLowerCase()));
  const categories = new Map(
    types.map((type) => [type.name.toLowerCase(), new Map((type.states || []).map((state) => [state.name.toLowerCase(), state.category]))]),
  );
  const categoryIn = (type: unknown) => (state: string) =>
    categories.get(String(type || "").toLowerCase())?.get(state.toLowerCase()) || guessCategory(state);
  const categoryOf = (item: WorkItem) => categoryIn(item.fields["System.WorkItemType"])(String(item.fields["System.State"] || ""));

  const ids = below.filter((item) => item.category !== "Removed").map((item) => item.id);
  const items =
    level === "requirement" ? [root] : ids.length ? await getWorkItemsWithRelations(project, ids.slice(0, MAX_TRACK_ITEMS)) : [];
  const caseIds = [...new Set(items.flatMap((item) => testCaseIds(item.relations)))];

  const histories = new Map<number, History | undefined>();
  const [deliveries, cases] = await Promise.all([
    readDeliveries(project, items).catch(() => undefined),
    caseIds.length
      ? getWorkItemsMany(project, caseIds, ["System.Id", "System.Title", "System.State", "System.WorkItemType"]).catch(() => [])
      : Promise.resolve([] as WorkItem[]),
    mapLimit([...new Set([root.id, ...items.map((item) => item.id)])], 6, async (id) => histories.set(id, await readHistory(project, id))),
  ]);
  const testCases = new Map(
    cases.map((testCase) => [testCase.id, { title: String(testCase.fields["System.Title"] || ""), category: categoryOf(testCase) }]),
  );
  const delivered = new Map((deliveries?.items || []).map((entry) => [entry.id, entry]));

  return {
    input: {
      level,
      root: {
        id: root.id,
        category: categoryOf(root),
        proof: shapedProof(root.fields, histories.get(root.id), root.id),
        ...stateSince(root.fields, histories.get(root.id)),
      },
      items: items.map((item) => {
        const delivery = delivered.get(item.id);
        return itemProof({
          id: item.id,
          type: String(item.fields["System.WorkItemType"] || ""),
          category: categoryOf(item),
          fields: item.fields,
          relations: item.relations,
          history: histories.get(item.id),
          categoryOf: categoryIn(item.fields["System.WorkItemType"]),
          ...(sizeField ? { sizeField } : {}),
          testCases,
          ...(delivery
            ? { delivery: { pullRequests: delivery.pullRequests, reach: delivery.reach, deployments: delivery.deployments } }
            : {}),
          deliveryUnread: !deliveries || deliveries.unread.has(item.id),
        });
      }),
    },
    capped: ids.length > MAX_TRACK_ITEMS,
  };
}

/**
 * Adds when each point's latest result was recorded (its own result in its latest run, not the run's end) and the
 * run's link, reading each run's results once. A point whose result can't be found stays undated.
 */
export async function datePoints(project: AdoProject, points: readonly TestPointProof[]): Promise<TestPointProof[]> {
  const runIds = [...new Set(points.map((point) => point.runId).filter((id): id is number => !!id))].slice(0, MAX_RUNS);
  const dates = new Map<string, string>();
  await mapLimit(runIds, 6, async (runId) => {
    const results = await listRunResultsWithBugs(project, runId).catch(() => [] as PointResult[]);
    for (const result of results) {
      const pointId = Number(result.testPoint?.id);
      const key = `${runId}|${pointId}`;
      if (pointId && result.completedDate && (!dates.has(key) || result.completedDate > dates.get(key)!))
        dates.set(key, result.completedDate);
    }
  });
  return points.map((point) => {
    if (!point.runId) return point;
    const at = point.pointId ? dates.get(`${point.runId}|${point.pointId}`) : undefined;
    return { ...point, ...(at ? { at } : {}), runUrl: testRunUrl(project, point.runId) };
  });
}
