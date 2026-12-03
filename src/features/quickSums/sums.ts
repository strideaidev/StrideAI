// Quick sums: the totals of a selection of work items and how far the selection has come. Pure, so the dialog only reads
// the items and draws the answer. Each number field is summed by itself: points and hours are never added together.

/** The number fields summed, in the order shown: size first, then hours. Only the ones the project has are read. */
export const SUM_FIELDS = [
  "Microsoft.VSTS.Scheduling.StoryPoints",
  "Microsoft.VSTS.Scheduling.Effort",
  "Microsoft.VSTS.Scheduling.Size",
  "Microsoft.VSTS.Scheduling.OriginalEstimate",
  "Microsoft.VSTS.Scheduling.RemainingWork",
  "Microsoft.VSTS.Scheduling.CompletedWork",
] as const;

/** More selected items than this are left out, and the dialog says so. */
export const SUMS_LIMIT = 1000;

const REMAINING_WORK = "Microsoft.VSTS.Scheduling.RemainingWork";
const COMPLETED_WORK = "Microsoft.VSTS.Scheduling.CompletedWork";

/** One selected item: its state, the state's category as the process defines it, and its fields. */
export interface SumItem {
  state: string;
  /** Proposed, InProgress, Resolved, Completed or Removed. */
  category: string;
  fields: Record<string, unknown>;
}

export interface FieldTotal {
  field: string;
  total: number;
  /** Items that carry a number in this field. */
  items: number;
}

export interface StateCount {
  state: string;
  group: StateGroup;
  count: number;
}

export type StateGroup = "notStarted" | "inProgress" | "done" | "removed";

export interface QuickSums {
  /** Every selected item that was read, removed ones included. */
  count: number;
  /** Fields at least one item has a number in, in SUM_FIELDS order. */
  totals: FieldTotal[];
  /** Items per state, in the order of the bar: done, in progress, not started, then removed. */
  states: StateCount[];
  notStarted: number;
  inProgress: number;
  done: number;
  removed: number;
  /** Done items out of the ones not removed, whole percent. */
  percentDone: number;
  /** Completed Work out of Completed plus Remaining Work, whole percent; missing when the items carry no hours. */
  percentHours?: number;
}

const GROUP_ORDER: StateGroup[] = ["done", "inProgress", "notStarted", "removed"];

function groupOf(category: string): StateGroup {
  const value = category.toLowerCase();
  if (value === "completed") return "done";
  if (value === "removed") return "removed";
  return value === "inprogress" || value === "resolved" ? "inProgress" : "notStarted";
}

const round = (value: number) => Math.round(value * 100) / 100;
const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

export function quickSums(items: SumItem[], fields: readonly string[] = SUM_FIELDS): QuickSums {
  const totals = fields
    .map((field) => {
      const values = items.map((item) => item.fields[field]).filter(isNumber);
      return { field, total: round(values.reduce((sum, value) => sum + value, 0)), items: values.length };
    })
    .filter((total) => total.items > 0);
  const byState = new Map<string, StateCount>();
  const groups: Record<StateGroup, number> = { notStarted: 0, inProgress: 0, done: 0, removed: 0 };
  for (const item of items) {
    const group = groupOf(item.category);
    groups[group]++;
    const key = item.state.toLowerCase();
    const entry = byState.get(key) || { state: item.state, group, count: 0 };
    entry.count++;
    byState.set(key, entry);
  }
  const states = [...byState.values()].sort(
    (a, b) => GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group) || b.count - a.count || a.state.localeCompare(b.state),
  );
  const counted = items.length - groups.removed;
  const hours = (field: string) => totals.find((total) => total.field === field)?.total || 0;
  const worked = hours(COMPLETED_WORK) + hours(REMAINING_WORK);
  return {
    count: items.length,
    totals,
    states,
    ...groups,
    percentDone: counted ? Math.round((groups.done / counted) * 100) : 0,
    ...(worked > 0 ? { percentHours: Math.round((hours(COMPLETED_WORK) / worked) * 100) } : {}),
  };
}
