// Break down: an outline of new child items under an existing work item, where each line's indent is a real backlog
// level. Tab moves a line (with the lines under it) one level down, Shift+Tab one level up, so a Story can't end up under
// a Task, and the tree that gets created is exactly the one on screen. Pure, so the card and the tests share it.
import { BacklogLevel, levelOf } from "../../lib/backlogLevels";

export const MAX_OUTLINE_LINES = 60;
const MAX_TITLE = 255;
const MAX_DESCRIPTION = 4000;
const MAX_CRITERIA = 2000;
const CRITERIA_FIELD = "Microsoft.VSTS.Common.AcceptanceCriteria";

/** A backlog level below the item being broken down; index 0 is where its direct children go. */
export interface OutlineLevel {
  name: string;
  types: string[];
}

export interface OutlineLine {
  /** Stable for the life of the card: React keys, focus, and the ref of the item it creates. */
  key: string;
  /** Index into the outline's levels: 0 for direct children, 1 for their children, and so on. */
  level: number;
  type: string;
  title: string;
  description?: string;
  criteria?: string;
  /** Task templates: the kind of work, and the hours it is estimated at. Written only where the type has the fields. */
  activity?: string;
  estimate?: number;
}

/** The fields of one work item type that an estimate and an activity are written to; a type without them gets neither. */
export interface TaskFields {
  /** Fields the hours go into: Original Estimate and Remaining Work, whichever the type has. */
  hours: string[];
  activity?: string;
  activities?: string[];
}

/** The task fields of each type that may appear in an outline, by the type's name in lower case. */
export type TaskFieldsByType = Record<string, TaskFields>;

export interface OutlineIssue {
  title?: string;
  message: string;
}

/**
 * The levels below an item, top first: where its children and their children can go. Undefined when the item's type
 * isn't on a backlog or sits on the bottom level, because then there is nothing to break it into.
 */
export function outlineLevels(levels: BacklogLevel[], rootType: string | undefined): OutlineLevel[] | undefined {
  const own = levelOf(levels, rootType);
  if (!own) return undefined;
  const below = levels.slice(levels.indexOf(own) + 1).map((level) => ({ name: level.name, types: [...level.types] }));
  return below.length ? below : undefined;
}

const levelWithType = (levels: OutlineLevel[], type: string) =>
  levels.findIndex((level) => level.types.some((name) => name.toLowerCase() === type.toLowerCase()));

/** The type as the level spells it, or the level's default type when the level doesn't have it. */
function typeOn(levels: OutlineLevel[], level: number, type: string): string {
  const types = levels[level]?.types || [];
  return types.find((name) => name.toLowerCase() === type.toLowerCase()) || types[0] || type;
}

const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");

/**
 * Keeps the outline well formed: the first line is a direct child, and no line is more than one level below the line
 * before it, so every line has a parent one level up. Types follow the level.
 */
export function normalize(lines: OutlineLine[], levels: OutlineLevel[]): OutlineLine[] {
  let previous = -1;
  return lines.map((line) => {
    const level = Math.max(0, Math.min(line.level, previous + 1, levels.length - 1));
    previous = level;
    const type = typeOn(levels, level, line.type);
    return level === line.level && type === line.type ? line : { ...line, level, type };
  });
}

/** The model's draft as outline lines: types it can't place are put on the top level and reported, never guessed silently. */
export function cleanOutline(
  raw: unknown,
  levels: OutlineLevel[],
  key: (index: number) => string = (index) => `l${index + 1}`,
): { lines: OutlineLine[]; issues: OutlineIssue[] } {
  const issues: OutlineIssue[] = [];
  const lines: OutlineLine[] = [];
  const entries = Array.isArray(raw) ? raw : [];
  if (entries.length > MAX_OUTLINE_LINES) issues.push({ message: `Only the first ${MAX_OUTLINE_LINES} items were kept.` });
  for (const entry of entries.slice(0, MAX_OUTLINE_LINES)) {
    if (!entry || typeof entry !== "object") continue;
    const value = entry as Record<string, unknown>;
    const title = text(value.title, MAX_TITLE);
    if (!title) continue;
    const type = text(value.type, 128);
    let level = type ? levelWithType(levels, type) : 0;
    if (level < 0) {
      issues.push({ title, message: `"${type}" isn't a type on the levels below the item; it was put on ${levels[0].name}.` });
      level = 0;
    }
    const description = text(value.description, MAX_DESCRIPTION);
    const criteria = text(value.acceptanceCriteria, MAX_CRITERIA);
    lines.push({
      key: key(lines.length),
      level,
      type: type || levels[0].types[0],
      title,
      ...(description ? { description } : {}),
      ...(criteria ? { criteria } : {}),
    });
  }
  const normalized = normalize(lines, levels);
  normalized.forEach((line, index) => {
    if (line.level !== lines[index].level)
      issues.push({ title: line.title, message: `Moved up to ${levels[line.level].name}: it had no parent on the level above.` });
  });
  return { lines: normalized, issues };
}

/** The index just after a line's own lines: everything below it that is deeper than it. */
export function blockEnd(lines: OutlineLine[], index: number): number {
  let end = index + 1;
  while (end < lines.length && lines[end].level > lines[index].level) end++;
  return end;
}

function shift(lines: OutlineLine[], index: number, by: number, levels: OutlineLevel[]): OutlineLine[] {
  const end = blockEnd(lines, index);
  const moved = lines.map((line, position) =>
    position >= index && position < end ? { ...line, level: line.level + by, type: typeOn(levels, line.level + by, line.type) } : line,
  );
  return normalize(moved, levels);
}

/** Tab: one level down, under the line above. Its own lines come along; nothing moves past the bottom level. */
export function canIndent(lines: OutlineLine[], index: number, levels: OutlineLevel[]): boolean {
  if (index <= 0 || index >= lines.length) return false;
  if (lines[index].level > lines[index - 1].level) return false;
  const deepest = Math.max(...lines.slice(index, blockEnd(lines, index)).map((line) => line.level));
  return deepest + 1 < levels.length;
}

export function indent(lines: OutlineLine[], index: number, levels: OutlineLevel[]): OutlineLine[] {
  return canIndent(lines, index, levels) ? shift(lines, index, 1, levels) : lines;
}

/** Shift+Tab: one level up, with its own lines. The lines after it on its old level become its children. */
export function canOutdent(lines: OutlineLine[], index: number): boolean {
  return index >= 0 && index < lines.length && lines[index].level > 0;
}

export function outdent(lines: OutlineLine[], index: number, levels: OutlineLevel[]): OutlineLine[] {
  return canOutdent(lines, index) ? shift(lines, index, -1, levels) : lines;
}

/**
 * Enter: a new empty line after this one. On a line that already has lines under it, the new line becomes its first
 * child, the way an outline keeps a parent's children together; otherwise it is the next sibling.
 */
export function insertAfter(
  lines: OutlineLine[],
  index: number,
  key: string,
  levels: OutlineLevel[],
): { lines: OutlineLine[]; index: number } {
  if (!levels.length) return { lines, index: -1 };
  if (index < 0 || index >= lines.length) {
    const line = { key, level: 0, type: levels[0].types[0], title: "" };
    return { lines: [...lines, line], index: lines.length };
  }
  const current = lines[index];
  const hasChildren = index + 1 < lines.length && lines[index + 1].level > current.level;
  const level = hasChildren ? current.level + 1 : current.level;
  const line: OutlineLine = { key, level, type: typeOn(levels, level, hasChildren ? lines[index + 1].type : current.type), title: "" };
  const next = [...lines.slice(0, index + 1), line, ...lines.slice(index + 1)];
  return { lines: normalize(next, levels), index: index + 1 };
}

/** Removes one line; the lines under it move up to stay attached to the tree. */
export function removeLine(lines: OutlineLine[], index: number, levels: OutlineLevel[]): OutlineLine[] {
  if (index < 0 || index >= lines.length) return lines;
  const end = blockEnd(lines, index);
  const next = lines.map((line, position) => (position > index && position < end ? { ...line, level: line.level - 1 } : line));
  next.splice(index, 1);
  return normalize(
    next.map((line) => ({ ...line, type: typeOn(levels, line.level, line.type) })),
    levels,
  );
}

/** Each line's parent line, or undefined for a direct child of the item being broken down. */
export function parentKeys(lines: OutlineLine[]): (string | undefined)[] {
  const stack: OutlineLine[] = [];
  return lines.map((line) => {
    while (stack.length && stack[stack.length - 1].level >= line.level) stack.pop();
    const parent = stack[stack.length - 1];
    stack.push(line);
    return parent && parent.level === line.level - 1 ? parent.key : undefined;
  });
}

export interface OutlineCreateItem {
  ref: string;
  type: string;
  title: string;
  parentRef?: string;
  parentId?: number;
  fields: Record<string, unknown>;
}

/** The item being broken down. New items start in its area and iteration, as children added on its form do. */
export interface OutlineRoot {
  id: number;
  type?: string;
  title?: string;
  area?: string;
  iteration?: string;
}

/**
 * The create_work_items arguments: lines without a title are left out, and the lines under them move up a level. A
 * line's hours and activity are written only to the fields its type has (`taskFields`), so a process without them
 * still saves.
 */
export function outlineToCreateItems(
  lines: OutlineLine[],
  root: OutlineRoot,
  levels: OutlineLevel[],
  taskFields: TaskFieldsByType = {},
): OutlineCreateItem[] {
  let kept = lines;
  for (let index = kept.findIndex((line) => !line.title.trim()); index >= 0; index = kept.findIndex((line) => !line.title.trim()))
    kept = removeLine(kept, index, levels);
  const parents = parentKeys(kept);
  return kept.map((line, index) => {
    const fields: Record<string, unknown> = {};
    if (root.area) fields["System.AreaPath"] = root.area;
    if (root.iteration) fields["System.IterationPath"] = root.iteration;
    if (line.description?.trim()) fields["System.Description"] = line.description.trim();
    if (line.criteria?.trim()) fields[CRITERIA_FIELD] = line.criteria.trim();
    const own = taskFields[line.type.toLowerCase()];
    if (own && typeof line.estimate === "number" && Number.isFinite(line.estimate) && line.estimate >= 0)
      for (const field of own.hours) fields[field] = line.estimate;
    if (own?.activity && line.activity?.trim()) fields[own.activity] = line.activity.trim();
    const parent = parents[index];
    return {
      ref: line.key,
      type: line.type,
      title: line.title.trim().slice(0, MAX_TITLE),
      ...(parent ? { parentRef: parent } : { parentId: root.id }),
      fields,
    };
  });
}
