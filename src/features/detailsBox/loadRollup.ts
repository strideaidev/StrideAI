// Reads what the Rollup needs for one work item: its descendants, their states' categories and sizes. One WIQL query and
// batched reads of three fields; the backlog levels, types and field list come from the shared 12-hour cache.
import { AdoProject, getFieldDefinitions, getWorkItemsMany, listBacklogLevels, listWorkItemTypes, queryByWiql } from "../../platform/ado";
import { BacklogLevel } from "../../lib/backlogLevels";
import { guessCategory, POINT_FIELDS, rollup, RollupItem, RollupSummary } from "../../lib/rollup";

import { ROLLUP_LIMIT } from "./rollupBar";

export interface LoadedRollup {
  summary?: RollupSummary;
  levels: BacklogLevel[];
  capped: boolean;
}

/** Parent and child of every hierarchy link below a work item, in tree order, up to `limit` links. */
export async function descendantLinks(project: AdoProject, rootId: number, limit: number): Promise<{ parent: number; child: number }[]> {
  const tree = await queryByWiql(
    project,
    [
      "SELECT [System.Id] FROM WorkItemLinks WHERE",
      `[Source].[System.Id] = ${rootId}`,
      "AND [System.Links.LinkType] = 'System.LinkTypes.Hierarchy-Forward'",
      "MODE (Recursive)",
    ].join(" "),
    undefined,
    limit,
  );
  return (tree.workItemRelations || [])
    .map((relation) => ({ parent: relation.source?.id || 0, child: relation.target?.id || 0 }))
    .filter((link) => link.parent && link.child && link.child !== rootId);
}

export async function descendantIds(project: AdoProject, rootId: number): Promise<number[]> {
  return [...new Set((await descendantLinks(project, rootId, ROLLUP_LIMIT + 1)).map((link) => link.child))];
}

export async function loadRollup(project: AdoProject, rootId: number, rootType: string): Promise<LoadedRollup> {
  const [levels, types, definitions, found] = await Promise.all([
    listBacklogLevels(project).catch(() => [] as BacklogLevel[]),
    listWorkItemTypes(project).catch(() => []),
    getFieldDefinitions(project).catch(() => new Map()),
    descendantIds(project, rootId),
  ]);
  const capped = found.length > ROLLUP_LIMIT;
  const ids = found.slice(0, ROLLUP_LIMIT);
  if (!ids.length) return { levels, capped: false };
  const sizeField = POINT_FIELDS.find((field) => definitions.has(field.toLowerCase()));
  const fields = ["System.Id", "System.WorkItemType", "System.State", ...(sizeField ? [sizeField] : [])];
  const categories = new Map(
    types.map((type) => [type.name.toLowerCase(), new Map((type.states || []).map((state) => [state.name.toLowerCase(), state.category]))]),
  );
  const items: RollupItem[] = (await getWorkItemsMany(project, ids, fields)).map((item) => {
    const type = String(item.fields["System.WorkItemType"] || "");
    const state = String(item.fields["System.State"] || "");
    const size = sizeField ? Number(item.fields[sizeField]) : NaN;
    return {
      id: item.id,
      type,
      category: categories.get(type.toLowerCase())?.get(state.toLowerCase()) || guessCategory(state),
      ...(Number.isFinite(size) ? { size } : {}),
    };
  });
  return { summary: rollup(levels, rootType, items), levels, capped };
}
