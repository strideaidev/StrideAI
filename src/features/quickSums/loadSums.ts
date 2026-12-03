// Reads what Quick sums needs for a selection: each item's state and the number fields the project has. Batched reads of
// a handful of fields; the work item types and the field list come from the shared 12-hour cache.
import { AdoProject, getFieldDefinitions, getWorkItemsMany, listWorkItemTypes } from "../../platform/ado";
import { guessCategory } from "../../lib/rollup";
import { quickSums, QuickSums, SUM_FIELDS, SumItem, SUMS_LIMIT } from "./sums";

export interface LoadedSums {
  sums: QuickSums;
  /** Each summed field's name as the project shows it. */
  names: Record<string, string>;
  /** The selection was longer than SUMS_LIMIT. */
  capped: boolean;
  /** Selected items that could not be read: in another project, deleted, or not visible to this person. */
  missing: number;
}

export async function loadSums(project: AdoProject, selected: number[]): Promise<LoadedSums> {
  const ids = selected.slice(0, SUMS_LIMIT);
  const [types, definitions] = await Promise.all([
    listWorkItemTypes(project).catch(() => []),
    getFieldDefinitions(project).catch(() => new Map<string, { name: string }>()),
  ]);
  // Asking for a field the project doesn't have fails the whole read, so only its own fields are requested.
  const fields = SUM_FIELDS.filter((field) => definitions.has(field.toLowerCase()));
  const categories = new Map(
    types.map((type) => [type.name.toLowerCase(), new Map((type.states || []).map((state) => [state.name.toLowerCase(), state.category]))]),
  );
  const read = await getWorkItemsMany(project, ids, ["System.WorkItemType", "System.State", ...fields]);
  const items: SumItem[] = read.map((item) => {
    const type = String(item.fields["System.WorkItemType"] || "");
    const state = String(item.fields["System.State"] || "");
    return { state, category: categories.get(type.toLowerCase())?.get(state.toLowerCase()) || guessCategory(state), fields: item.fields };
  });
  return {
    sums: quickSums(items, fields),
    names: Object.fromEntries(fields.map((field) => [field, definitions.get(field.toLowerCase())?.name || field])),
    capped: selected.length > SUMS_LIMIT,
    missing: ids.length - read.length,
  };
}
