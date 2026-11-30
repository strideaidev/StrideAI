// Reads what the delivery track needs for one Story, Feature or Epic: the item with its links, the Stories and Bugs
// below a Feature or Epic (already found by the box's rollup), and whether their linked builds succeeded. Pull requests
// only count as linked, so they need no reads. Test results come from the box's Tests strip, which reads them anyway.
import {
  AdoProject,
  getBuild,
  getFieldDefinitions,
  getWorkItem,
  getWorkItemsWithRelations,
  listWorkItemTypes,
  WorkItem,
} from "../../platform/ado";
import { mapLimit } from "../../lib/async";
import { guessCategory, POINT_FIELDS, RollupItem } from "../../lib/rollup";
import { artifactIds, hasText, testLinks, TrackInput, TrackItem } from "./track";

/** The most Stories and Bugs read below a Feature or Epic, and the most linked builds checked. */
export const MAX_TRACK_ITEMS = 100;
const MAX_BUILDS = 40;
const CRITERIA = "Microsoft.VSTS.Common.AcceptanceCriteria";
const DESCRIPTION = "System.Description";
const REPRO = "Microsoft.VSTS.TCM.ReproSteps";

export interface LoadedTrack {
  input: Omit<TrackInput, "tests">;
  /** More Stories and Bugs than were read. */
  capped: boolean;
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
  const categoryOf = (item: WorkItem) => {
    const state = String(item.fields["System.State"] || "");
    return categories.get(String(item.fields["System.WorkItemType"] || "").toLowerCase())?.get(state.toLowerCase()) || guessCategory(state);
  };
  const ids = below.filter((item) => item.category !== "Removed").map((item) => item.id);
  const items =
    level === "requirement" ? [root] : ids.length ? await getWorkItemsWithRelations(project, ids.slice(0, MAX_TRACK_ITEMS)) : [];

  const links = new Map(items.map((item) => [item.id, artifactIds(item.relations)]));
  const buildIds = [...new Set([...links.values()].flatMap((entry) => entry.builds))].slice(0, MAX_BUILDS);
  const succeeded = new Set<number>();
  await mapLimit(buildIds, 6, async (id) => {
    const build = await getBuild(project, id).catch(() => undefined);
    if (build?.result === "succeeded" || build?.result === "partiallySucceeded") succeeded.add(id);
  });

  const trackItems: TrackItem[] = items.map((item) => {
    const found = links.get(item.id)!;
    const type = String(item.fields["System.WorkItemType"] || "").toLowerCase();
    // A bug's repro steps say what it needs, so they count as its criteria when it has none of its own.
    const criteria = hasText(item.fields[CRITERIA]) || (type === "bug" && hasText(item.fields[REPRO]));
    const size = sizeField ? Number(item.fields[sizeField]) : NaN;
    return {
      id: item.id,
      category: categoryOf(item),
      hasCriteria: criteria,
      ...(sizeField ? { sized: Number.isFinite(size) && size > 0 } : {}),
      tests: testLinks(item.relations),
      pullRequests: found.pullRequests.length,
      deployments: found.builds.filter((id) => succeeded.has(id)).length + found.releases,
    };
  });
  return {
    input: {
      level,
      root: {
        id: root.id,
        category: categoryOf(root),
        hasDescription: hasText(root.fields[DESCRIPTION], 30) || hasText(root.fields[REPRO], 30),
      },
      items: trackItems,
    },
    capped: ids.length > MAX_TRACK_ITEMS,
  };
}
