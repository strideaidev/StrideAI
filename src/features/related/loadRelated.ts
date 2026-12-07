// Reads what the Related section of the StrideAI box needs: the item's parent with how far its children have come, and
// the items whose words are most like this one's, scored the same way as the chat's find_similar_work_items. One read
// of the item with its links, one search and one batched read; the parent's progress reuses the box's rollup.
import { AdoProject, getWorkItem, getWorkItemsMany, queryIds, WorkItem, workItemUrl } from "../../platform/ado";
import { RollupSummary } from "../../lib/rollup";
import { keywords, similarity } from "../metrics/insights";
import { loadRollup } from "../detailsBox/loadRollup";

/** A match at or above this is shown; above LIKELY it is called a likely duplicate. */
export const SHOW_FROM = 0.3;
export const LIKELY = 0.5;
export const MAX_SIMILAR = 3;

export interface ParentSummary {
  id: number;
  type: string;
  title: string;
  state: string;
  url: string;
  summary?: RollupSummary;
}

export interface SimilarMatch {
  id: number;
  type: string;
  title: string;
  state: string;
  url: string;
  /** 0 to 1. */
  similarity: number;
  /** Already linked to this item as a duplicate, so it needs no button. */
  linked: boolean;
}

export interface LoadedRelated {
  parent?: ParentSummary;
  similar: SimilarMatch[];
}

const PARENT = "System.LinkTypes.Hierarchy-Reverse";
const DUPLICATE = /^System\.LinkTypes\.Duplicate-/;

/** The work item ID at the end of a relation's URL, or undefined for links to anything else. */
export function linkedId(url: string | undefined): number | undefined {
  const match = /\/workItems\/(\d+)$/i.exec(url || "");
  return match ? Number(match[1]) : undefined;
}

const plain = (html: unknown, max: number) =>
  String(html || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);

/** Ranks candidates against the item: most alike first, at most MAX_SIMILAR, none below SHOW_FROM. */
export function rankSimilar(
  item: { title: string; text: string },
  candidates: readonly WorkItem[],
  skip: ReadonlySet<number>,
  duplicates: ReadonlySet<number>,
  url: (id: number) => string,
): SimilarMatch[] {
  return candidates
    .filter((candidate) => !skip.has(candidate.id))
    .map((candidate) => ({
      candidate,
      score: similarity(
        item.title,
        item.text,
        String(candidate.fields["System.Title"] || ""),
        plain(candidate.fields["System.Description"], 600),
      ),
    }))
    .filter((entry) => entry.score >= SHOW_FROM)
    .sort((a, b) => b.score - a.score || b.candidate.id - a.candidate.id)
    .slice(0, MAX_SIMILAR)
    .map(({ candidate, score }) => ({
      id: candidate.id,
      type: String(candidate.fields["System.WorkItemType"] || ""),
      title: String(candidate.fields["System.Title"] || ""),
      state: String(candidate.fields["System.State"] || ""),
      url: url(candidate.id),
      similarity: score,
      linked: duplicates.has(candidate.id),
    }));
}

/** The search for items like this one: the same type, words from its title, not itself, removed items left out. */
export function similarQuery(title: string, type: string, id: number): string | undefined {
  const words = keywords(title, 4);
  if (!words.length) return undefined;
  const quote = (value: string) => `'${value.replace(/'/g, "''")}'`;
  return [
    "SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project",
    `AND (${words.map((word) => `[System.Title] CONTAINS ${quote(word)}`).join(" OR ")})`,
    type ? `AND [System.WorkItemType] = ${quote(type)}` : "",
    `AND [System.Id] <> ${id}`,
    "AND [System.State] <> 'Removed'",
    "ORDER BY [System.ChangedDate] DESC",
  ]
    .filter(Boolean)
    .join(" ");
}

export async function loadRelated(project: AdoProject, id: number): Promise<LoadedRelated> {
  const item = await getWorkItem(project, id);
  const fields = item.fields;
  const title = String(fields["System.Title"] || "");
  const type = String(fields["System.WorkItemType"] || "");
  const relations = item.relations || [];
  const parentId = relations.filter((relation) => relation.rel === PARENT).map((relation) => linkedId(relation.url))[0];
  const linked = new Set(relations.map((relation) => linkedId(relation.url)).filter((entry): entry is number => !!entry));
  const duplicates = new Set(
    relations
      .filter((relation) => DUPLICATE.test(relation.rel || ""))
      .map((relation) => linkedId(relation.url))
      .filter((entry): entry is number => !!entry),
  );

  const readParent = async (): Promise<ParentSummary | undefined> => {
    if (!parentId) return undefined;
    const [parent] = await getWorkItemsMany(project, [parentId], ["System.Id", "System.Title", "System.WorkItemType", "System.State"]);
    if (!parent) return undefined;
    const parentType = String(parent.fields["System.WorkItemType"] || "");
    const summary = (await loadRollup(project, parentId, parentType).catch(() => undefined))?.summary;
    return {
      id: parentId,
      type: parentType,
      title: String(parent.fields["System.Title"] || ""),
      state: String(parent.fields["System.State"] || ""),
      url: workItemUrl(project, parentId),
      ...(summary ? { summary } : {}),
    };
  };
  const readSimilar = async (): Promise<SimilarMatch[]> => {
    const query = similarQuery(title, type, id);
    if (!query) return [];
    const candidates = await getWorkItemsMany(project, (await queryIds(project, query, 100)).slice(0, 100), [
      "System.Id",
      "System.Title",
      "System.WorkItemType",
      "System.State",
      "System.Description",
    ]);
    // Linked items other than duplicates (parent, children, related) are already known, so they are not offered.
    const skip = new Set([id, ...[...linked].filter((entry) => !duplicates.has(entry))]);
    const text = plain(fields["System.Description"] || fields["Microsoft.VSTS.TCM.ReproSteps"], 1500);
    return rankSimilar({ title, text }, candidates, skip, duplicates, (entry) => workItemUrl(project, entry));
  };
  const [parent, similar] = await Promise.all([readParent(), readSimilar().catch(() => [] as SimilarMatch[])]);
  return { ...(parent ? { parent } : {}), similar };
}
