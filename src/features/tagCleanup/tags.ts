// Tag clean-up, the pure part: how often each tag is used, which tags look like the same tag written differently, and
// what merging some tags into one does to an item's tag list. No AI: the groups come from fixed rules that a person
// can check by eye (separators, plurals, one typo), and nothing changes until they apply a merge.

/**
 * At most this many work items are read for the counts, the most recently changed first. WIQL can't ask for "has a tag"
 * (Azure DevOps refuses every operator for that on System.Tags), so the count reads items and keeps the tagged ones. A
 * merge doesn't depend on this limit: it asks for the items of each tag by name.
 */
export const TAG_SCAN_LIMIT = 20000;
/** Azure DevOps refuses longer tags. */
export const TAG_MAX_LENGTH = 400;

export interface TagUsage {
  /** The tag as most items spell it. Azure DevOps treats tags without regard to case. */
  name: string;
  /** Items that carry it. */
  count: number;
}

export interface TaggedItem {
  id: number;
  rev?: number;
  tags: string;
}

/** The tags of one item, as Azure DevOps stores them ("a; b; c"). */
export function splitTags(value: unknown): string[] {
  if (typeof value !== "string") return [];
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const part of value.split(";")) {
    const tag = part.trim();
    if (tag && !seen.has(tag.toLowerCase())) {
      seen.add(tag.toLowerCase());
      tags.push(tag);
    }
  }
  return tags;
}

export function joinTags(tags: string[]): string {
  return tags.join("; ");
}

/** Every tag with how many items carry it, most used first, then by name. */
export function countTags(items: TaggedItem[]): TagUsage[] {
  const counts = new Map<string, { count: number; spellings: Map<string, number> }>();
  for (const item of items) {
    for (const tag of splitTags(item.tags)) {
      const key = tag.toLowerCase();
      const entry = counts.get(key) || { count: 0, spellings: new Map<string, number>() };
      entry.count++;
      entry.spellings.set(tag, (entry.spellings.get(tag) || 0) + 1);
      counts.set(key, entry);
    }
  }
  return [...counts.values()]
    .map((entry) => ({ name: [...entry.spellings].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0], count: entry.count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/** The tag reduced to what tells it apart: lower case, no spaces or separators, no plural ending. */
export function tagKey(tag: string): string {
  const flat = tag
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[\s\-_./\\:]+/g, "");
  if (flat.length > 4 && /[^aeiou]ies$/.test(flat)) return `${flat.slice(0, -3)}y`;
  if (flat.length > 4 && /(ss|sh|ch|x)es$/.test(flat)) return flat.slice(0, -2);
  if (flat.length > 3 && flat.endsWith("s") && !flat.endsWith("ss")) return flat.slice(0, -1);
  return flat;
}

/** Whether two keys differ by one letter added, left out, swapped with its neighbour or changed. */
export function oneEditApart(a: string, b: string): boolean {
  if (a === b) return false;
  if (Math.abs(a.length - b.length) > 1) return false;
  if (a.length === b.length) {
    const diff: number[] = [];
    for (let index = 0; index < a.length && diff.length < 3; index++) if (a[index] !== b[index]) diff.push(index);
    if (diff.length === 1) return true;
    return diff.length === 2 && diff[1] === diff[0] + 1 && a[diff[0]] === b[diff[1]] && a[diff[1]] === b[diff[0]];
  }
  const [short, long] = a.length < b.length ? [a, b] : [b, a];
  let index = 0;
  while (index < short.length && short[index] === long[index]) index++;
  return short.slice(index) === long.slice(index + 1);
}

export interface TagGroup {
  /** The tags that look like one tag, most used first; the first is the suggested name to keep. */
  tags: TagUsage[];
  /** Why they were grouped. */
  reason: "spelling" | "typo";
}

/**
 * Tags that are probably one tag: the same once case, separators and plural endings are left out ("front-end",
 * "Frontend", "front end"), or one typo apart when both are at least six letters long ("regresion", "regression").
 * Numbers must match exactly, so "v1" and "v2" or "sprint 11" and "sprint 12" are never grouped.
 */
export function tagGroups(usages: TagUsage[]): TagGroup[] {
  const parent = usages.map((_, index) => index);
  const find = (index: number): number => (parent[index] === index ? index : (parent[index] = find(parent[index])));
  const typo = new Set<number>();
  const join = (a: number, b: number, byTypo: boolean) => {
    const [ra, rb] = [find(a), find(b)];
    if (ra === rb) return;
    parent[rb] = ra;
    if (byTypo) typo.add(ra);
    if (typo.has(rb)) typo.add(ra);
  };
  const keys = usages.map((usage) => tagKey(usage.name));
  const digits = keys.map((key) => key.replace(/\D+/g, " ").trim());
  const byKey = new Map<string, number>();
  keys.forEach((key, index) => {
    if (!key) return;
    const first = byKey.get(key);
    if (first === undefined) byKey.set(key, index);
    else join(first, index, false);
  });
  // One typo apart, compared only within a few letters of length so a large project stays quick.
  const distinct = [...byKey.entries()].filter(([key]) => key.length >= 6 && !/^\d+$/.test(key));
  distinct.sort((a, b) => a[0].length - b[0].length);
  for (let i = 0; i < distinct.length; i++) {
    for (let j = i + 1; j < distinct.length && distinct[j][0].length - distinct[i][0].length <= 1; j++) {
      const [a, b] = [distinct[i], distinct[j]];
      if (digits[a[1]] === digits[b[1]] && oneEditApart(a[0], b[0])) join(a[1], b[1], true);
    }
  }
  const groups = new Map<number, TagUsage[]>();
  usages.forEach((usage, index) => {
    const root = find(index);
    groups.set(root, [...(groups.get(root) || []), usage]);
  });
  return [...groups.entries()]
    .filter(([, tags]) => tags.length > 1)
    .map(([root, tags]) => ({
      tags: [...tags].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
      reason: typo.has(root) ? ("typo" as const) : ("spelling" as const),
    }))
    .sort((a, b) => total(b.tags) - total(a.tags));
}

const total = (tags: TagUsage[]) => tags.reduce((sum, tag) => sum + tag.count, 0);

/** Why a name can't be a tag, or undefined when it can. */
export function tagNameProblem(name: string): "empty" | "separator" | "long" | undefined {
  const text = name.trim();
  if (!text) return "empty";
  if (/[;,]/.test(text)) return "separator";
  if (text.length > TAG_MAX_LENGTH) return "long";
  return undefined;
}

/**
 * The item's tags after merging `sources` into `target`: every source tag is taken out and the target goes where the
 * first one was, written the way the target is written. Undefined when the item carries none of the source tags, or
 * when the only change would be the letter case, which Azure DevOps does not store per item.
 */
export function mergedTags(tags: string, sources: string[], target: string): string | undefined {
  const name = target.trim();
  const from = new Set(sources.map((source) => source.trim().toLowerCase()).filter((source) => source !== name.toLowerCase()));
  const current = splitTags(tags);
  if (!current.some((tag) => from.has(tag.toLowerCase()))) return undefined;
  const next: string[] = [];
  let placed = current.some((tag) => tag.toLowerCase() === name.toLowerCase());
  for (const tag of current) {
    if (from.has(tag.toLowerCase())) {
      if (!placed) {
        next.push(name);
        placed = true;
      }
    } else next.push(tag);
  }
  return joinTags(next);
}

export interface MergePlan {
  target: string;
  sources: string[];
  /** Items that change, with their tag list before and after. */
  changes: { id: number; rev?: number; before: string; after: string }[];
}

export function planMerge(items: TaggedItem[], sources: string[], target: string): MergePlan {
  const changes: MergePlan["changes"] = [];
  for (const item of items) {
    const after = mergedTags(item.tags, sources, target);
    if (after !== undefined) changes.push({ id: item.id, rev: item.rev, before: item.tags, after });
  }
  return { target: target.trim(), sources, changes };
}

/** A font size for the tag cloud: the most used tag is largest, on a log scale so one huge tag doesn't flatten the rest. */
export function cloudSize(count: number, max: number, smallest = 12, largest = 30): number {
  if (max <= 1) return smallest;
  return Math.round(smallest + ((largest - smallest) * Math.log(count)) / Math.log(max));
}
