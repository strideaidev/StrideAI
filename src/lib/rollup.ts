// Rollup: how far the items below a work item have come, counted on one backlog level so a Feature and its Tasks are
// never added together. Pure, so the Details box, the StrideAI tab and the dashboard widget share one answer.
import { BacklogLevel, LevelKind } from "./backlogLevels";

/** One item below the root, with its state's category as the process defines it. */
export interface RollupItem {
  id: number;
  type: string;
  /** Proposed, InProgress, Resolved, Completed or Removed. */
  category: string;
  /** Story points, effort or size; missing or not a number counts as unsized. */
  size?: number;
}

export interface RollupSummary {
  /** The level whose items were counted, such as "Stories". */
  level: string;
  unit: "points" | "items";
  done: number;
  inProgress: number;
  notStarted: number;
  total: number;
  /** Items counted, whatever the unit. */
  items: number;
  doneItems: number;
  /** Items on the counted level with no size, when counting points. */
  unsized: number;
  /** Whole percent done, 0 to 100. */
  percent: number;
}

/** The size fields of the standard processes: Agile, Scrum, CMMI. */
export const POINT_FIELDS = ["Microsoft.VSTS.Scheduling.StoryPoints", "Microsoft.VSTS.Scheduling.Effort", "Microsoft.VSTS.Scheduling.Size"];

export const STATE_CATEGORIES = ["Proposed", "InProgress", "Resolved", "Completed", "Removed"] as const;
export type StateCategory = (typeof STATE_CATEGORIES)[number];

/** A state's category from its name, for processes that don't report one. */
export function guessCategory(state: string): StateCategory {
  const value = state.toLowerCase();
  if (["closed", "done", "completed"].includes(value)) return "Completed";
  if (["removed", "cut"].includes(value)) return "Removed";
  if (value === "resolved") return "Resolved";
  if (["new", "proposed", "to do", "approved", "design"].includes(value)) return "Proposed";
  return "InProgress";
}

const DONE = new Set(["completed"]);
const STARTED = new Set(["inprogress", "resolved"]);

const round = (value: number) => Math.round(value * 10) / 10;

/**
 * The level to count for an item on `rootLevel`: the requirement level for portfolio items (stories roll up an Epic), the
 * task level for requirements. When no descendant sits on that level, the next level down that has any.
 */
export function countedLevel(levels: BacklogLevel[], rootLevel: BacklogLevel | undefined, items: RollupItem[]): BacklogLevel | undefined {
  const present = (level: BacklogLevel) => items.some((item) => level.types.some((type) => type.toLowerCase() === item.type.toLowerCase()));
  const below = rootLevel ? levels.slice(levels.indexOf(rootLevel) + 1) : levels;
  const preferred: LevelKind = rootLevel?.kind === "requirement" ? "task" : "requirement";
  return below.find((level) => level.kind === preferred && present(level)) || below.find(present);
}

/** Sums the descendants on the counted level; points when most of them carry a size, otherwise a count. */
export function rollup(levels: BacklogLevel[], rootType: string, items: RollupItem[]): RollupSummary | undefined {
  const rootLevel = levels.find((level) => level.types.some((type) => type.toLowerCase() === rootType.toLowerCase()));
  const level = countedLevel(levels, rootLevel, items);
  const onLevel = items.filter(
    (item) =>
      item.category.toLowerCase() !== "removed" && (!level || level.types.some((type) => type.toLowerCase() === item.type.toLowerCase())),
  );
  if (!onLevel.length) return undefined;
  const sized = onLevel.filter((item) => typeof item.size === "number" && Number.isFinite(item.size) && item.size > 0);
  // Points only tell the truth when most items have them; a few sized stories among many would skew the bar.
  const points = level?.kind !== "task" && sized.length > 0 && sized.length >= onLevel.length / 2;
  const weight = (item: RollupItem) => (points ? (sized.includes(item) ? (item.size as number) : 0) : 1);
  let done = 0;
  let inProgress = 0;
  let notStarted = 0;
  let doneItems = 0;
  for (const item of onLevel) {
    const category = item.category.toLowerCase();
    if (DONE.has(category)) {
      done += weight(item);
      doneItems++;
    } else if (STARTED.has(category)) inProgress += weight(item);
    else notStarted += weight(item);
  }
  const total = done + inProgress + notStarted;
  return {
    level: level?.name || "",
    unit: points ? "points" : "items",
    done: round(done),
    inProgress: round(inProgress),
    notStarted: round(notStarted),
    total: round(total),
    items: onLevel.length,
    doneItems,
    unsized: points ? onLevel.length - sized.length : 0,
    percent: total ? Math.round((done / total) * 100) : 0,
  };
}
