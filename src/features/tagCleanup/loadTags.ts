// Reads the project's tagged work items and applies a tag merge. Reads go in batches of 200 a few at a time. A merge
// first asks for every item that carries one of its tags, by name, so it reaches items past the counting limit too; each
// change is one work item save that checks the item's revision first, so a tag someone changed meanwhile is read again,
// not overwritten.
import { AdoProject, getWorkItemsBatch, queryIds } from "../../platform/ado";
import { apiUrl, escapeWiqlString, request } from "../../platform/ado/core";
import { errorText } from "../../lib/errors";
import { countTags, mergedTags, MergePlan, planMerge, splitTags, TAG_SCAN_LIMIT, TaggedItem, TagUsage } from "./tags";

export interface LoadedTags {
  /** The items that carry at least one tag. */
  items: TaggedItem[];
  usages: TagUsage[];
  /** Work items read to find them. */
  scanned: number;
  /** The project has more items than were read. */
  capped: boolean;
}

/** Runs `work` on every entry, at most `limit` at a time, in order of the entries. */
export async function inBatches<T, R>(entries: T[], limit: number, work: (entry: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array<R>(entries.length);
  let next = 0;
  const lanes = Array.from({ length: Math.min(limit, entries.length) }, async () => {
    while (next < entries.length) {
      const index = next++;
      results[index] = await work(entries[index]);
    }
  });
  await Promise.all(lanes);
  return results;
}

/** Every item of the project, newest change first. "Has a tag" can't be asked in WIQL, so the tags are read from each item. */
export const SCAN_QUERY = "SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project ORDER BY [System.ChangedDate] DESC";

/** The items that carry one tag. For System.Tags, Contains matches a whole tag, never part of one. */
export function taggedWithQuery(tag: string): string {
  return `SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project AND [System.Tags] CONTAINS '${escapeWiqlString(tag.trim())}'`;
}

async function readTags(project: AdoProject, ids: number[], onProgress?: (read: number) => void): Promise<TaggedItem[]> {
  const batches: number[][] = [];
  for (let index = 0; index < ids.length; index += 200) batches.push(ids.slice(index, index + 200));
  let read = 0;
  const results = await inBatches(batches, 4, async (batch) => {
    const items = await getWorkItemsBatch(project, batch, ["System.Tags"]);
    read += batch.length;
    onProgress?.(read);
    return items;
  });
  return results.flat().map((item) => ({ id: item.id, rev: item.rev, tags: String(item.fields["System.Tags"] || "") }));
}

export async function loadTags(project: AdoProject, onProgress?: (read: number, total: number) => void): Promise<LoadedTags> {
  const ids = await queryIds(project, SCAN_QUERY, TAG_SCAN_LIMIT);
  const items = (await readTags(project, ids, (read) => onProgress?.(read, ids.length))).filter((item) => splitTags(item.tags).length);
  return { items, usages: countTags(items), scanned: ids.length, capped: ids.length >= TAG_SCAN_LIMIT };
}

/** What merging `sources` into `target` changes, read fresh: every item that carries one of the source tags. */
export async function loadMergePlan(project: AdoProject, sources: string[], target: string): Promise<MergePlan> {
  const lists = await inBatches(sources, 4, (source) => queryIds(project, taggedWithQuery(source), TAG_SCAN_LIMIT));
  const ids = [...new Set(lists.flat())];
  return planMerge(await readTags(project, ids), sources, target);
}

export interface MergeResult {
  changed: number[];
  /** Items whose tags were already right when read again. */
  skipped: number[];
  failed: { id: number; error: string }[];
}

async function saveTags(project: AdoProject, id: number, rev: number | undefined, tags: string): Promise<void> {
  await request(`${apiUrl(project, `workitems/${id}`)}?api-version=7.0`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json-patch+json" },
    body: JSON.stringify([
      ...(rev !== undefined ? [{ op: "test", path: "/rev", value: rev }] : []),
      // "replace", not "add": on System.Tags Azure DevOps treats "add" as append and keeps the old tags.
      { op: "replace", path: "/fields/System.Tags", value: tags },
    ]),
  });
}

/** Applies the plan item by item. An item that changed since it was read is read again once and merged from there. */
export async function applyMerge(project: AdoProject, plan: MergePlan, onProgress?: (done: number) => void): Promise<MergeResult> {
  const result: MergeResult = { changed: [], skipped: [], failed: [] };
  let done = 0;
  await inBatches(plan.changes, 4, async (change) => {
    try {
      try {
        await saveTags(project, change.id, change.rev, change.after);
        result.changed.push(change.id);
      } catch (first) {
        if (change.rev === undefined) throw first;
        const [fresh] = await getWorkItemsBatch(project, [change.id], ["System.Tags"]);
        if (!fresh) throw first;
        const after = mergedTags(String(fresh.fields["System.Tags"] || ""), plan.sources, plan.target);
        if (after === undefined) result.skipped.push(change.id);
        else {
          await saveTags(project, change.id, fresh.rev, after);
          result.changed.push(change.id);
        }
      }
    } catch (error) {
      result.failed.push({ id: change.id, error: errorText(error) });
    }
    onProgress?.(++done);
  });
  return result;
}
