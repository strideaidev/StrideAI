// Backlog levels: the project's own hierarchy of work item types, read from its process (Epics, Features, Stories, Tasks,
// and any custom portfolio level above or between them), so actions such as Break down pick the right child type.

export type LevelKind = "portfolio" | "requirement" | "task";

export interface BacklogLevel {
  /** The backlog's name, such as "Epics" or "Initiatives". */
  name: string;
  kind: LevelKind;
  /** Higher is further up the hierarchy. */
  rank: number;
  /** Work item types on this level; the first is the default type for new items. */
  types: string[];
  /** Hidden from the current team's backlog navigation; the level still exists in the process. */
  hidden?: boolean;
}

interface RawBacklog {
  id?: unknown;
  name?: unknown;
  rank?: unknown;
  workItemTypes?: { name?: unknown }[];
  defaultWorkItemType?: { name?: unknown };
}

export interface RawBacklogConfiguration {
  portfolioBacklogs?: RawBacklog[];
  requirementBacklog?: RawBacklog;
  taskBacklog?: RawBacklog;
  hiddenBacklogs?: unknown[];
  bugsBehavior?: unknown;
}

const MAX_LEVELS = 12;

function level(raw: RawBacklog | undefined, kind: LevelKind, hidden: Set<string>): BacklogLevel | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const name = typeof raw.name === "string" ? raw.name.trim().slice(0, 80) : "";
  const rank = typeof raw.rank === "number" && Number.isFinite(raw.rank) ? raw.rank : NaN;
  const names = (Array.isArray(raw.workItemTypes) ? raw.workItemTypes : [])
    .map((type) => (typeof type?.name === "string" ? type.name.trim().slice(0, 128) : ""))
    .filter(Boolean);
  const preferred = typeof raw.defaultWorkItemType?.name === "string" ? raw.defaultWorkItemType.name.trim() : "";
  const types = preferred && names.includes(preferred) ? [preferred, ...names.filter((type) => type !== preferred)] : names;
  if (!name || Number.isNaN(rank) || !types.length) return undefined;
  return { name, kind, rank, types, ...(typeof raw.id === "string" && hidden.has(raw.id) ? { hidden: true } : {}) };
}

/**
 * The backlog configuration as levels from the top of the hierarchy down. Bugs join the requirement or task level when
 * the team tracks them there, the way Azure DevOps shows them. Anything malformed is left out rather than guessed.
 */
export function backlogLevels(raw: RawBacklogConfiguration | undefined): BacklogLevel[] {
  if (!raw || typeof raw !== "object") return [];
  const hidden = new Set(
    (Array.isArray(raw.hiddenBacklogs) ? raw.hiddenBacklogs : []).filter((id): id is string => typeof id === "string"),
  );
  const levels = [
    ...(Array.isArray(raw.portfolioBacklogs) ? raw.portfolioBacklogs : []).map((backlog) => level(backlog, "portfolio", hidden)),
    level(raw.requirementBacklog, "requirement", hidden),
    level(raw.taskBacklog, "task", hidden),
  ].filter((entry): entry is BacklogLevel => !!entry);
  const bugsWith = raw.bugsBehavior === "asRequirements" ? "requirement" : raw.bugsBehavior === "asTasks" ? "task" : undefined;
  const bugLevel = levels.find((entry) => entry.kind === bugsWith);
  if (bugLevel && !levels.some((entry) => entry.types.some((type) => type.toLowerCase() === "bug"))) bugLevel.types.push("Bug");
  return levels.sort((a, b) => b.rank - a.rank).slice(0, MAX_LEVELS);
}

/** The level a work item type sits on, if it is on a backlog at all (test cases and issues often are not). */
export function levelOf(levels: BacklogLevel[], type: string | undefined): BacklogLevel | undefined {
  const wanted = (type || "").trim().toLowerCase();
  return wanted ? levels.find((entry) => entry.types.some((name) => name.toLowerCase() === wanted)) : undefined;
}

/** The level right below a type's level: where its children belong. None for the bottom level or an unknown type. */
export function childLevel(levels: BacklogLevel[], type: string | undefined): BacklogLevel | undefined {
  const own = levelOf(levels, type);
  if (!own) return undefined;
  return levels[levels.indexOf(own) + 1];
}

/** One line for the model: the hierarchy from the top, with each level's types. */
export function describeLevels(levels: BacklogLevel[]): string {
  if (!levels.length) return "";
  const parts = levels.map((entry) => `${entry.name} (${entry.types.join(", ")})${entry.hidden ? " [hidden on the team backlog]" : ""}`);
  return `- Backlog levels, top to bottom: ${parts.join(" > ")}. An item's children belong on the next level down and use that level's first type unless the user asks for another; the bottom level has no child items.`;
}
