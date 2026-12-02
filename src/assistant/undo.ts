// Undo restores only what the approved change itself changed and nobody changed since, using snapshots taken just before and after it.
import { AdoProject, findWikiPage, getWorkItemsMany, updateWorkItem, Wiki, writeWikiPage } from "../platform/ado";
import { AgentContext, ToolArgs } from "./toolkit";
import { pagePath, resolveWiki } from "./tools/shared";

export type UndoRecord =
  | {
      kind: "workItems";
      /** For each item: the values to put back, and the values the change set, to spot later edits. */
      items: { id: number; restore: Record<string, unknown>; changed: Record<string, unknown> }[];
    }
  | { kind: "wiki"; wiki: Wiki; path: string; previous: string; changed: string };

export interface UndoState {
  record: UndoRecord;
  undoneAt?: number;
  summary?: string;
}

type Snapshot =
  | { kind: "workItems"; ids: number[]; before: Map<number, Record<string, unknown>> }
  | { kind: "wiki"; wiki: Wiki; path: string; previous: string };

/** Fields Azure DevOps sets itself, or that follow from others; putting them back would fail or fight the rules. */
const MANAGED = new Set(
  [
    "System.Id",
    "System.Rev",
    "System.Watermark",
    "System.ChangedDate",
    "System.ChangedBy",
    "System.AuthorizedDate",
    "System.AuthorizedAs",
    "System.RevisedDate",
    "System.PersonId",
    "System.CreatedDate",
    "System.CreatedBy",
    "System.TeamProject",
    "System.AreaId",
    "System.IterationId",
    "System.NodeName",
    "System.AreaLevel1",
    "System.IterationLevel1",
    "System.Reason",
    "System.History",
    "System.CommentCount",
    "System.BoardColumn",
    "System.BoardColumnDone",
    "System.BoardLane",
    "System.ExternalLinkCount",
    "System.HyperLinkCount",
    "System.AttachedFileCount",
    "System.RelatedLinkCount",
    "System.RemoteLinkCount",
    "Microsoft.VSTS.Common.StateChangeDate",
    "Microsoft.VSTS.Common.ActivatedDate",
    "Microsoft.VSTS.Common.ActivatedBy",
    "Microsoft.VSTS.Common.ResolvedDate",
    "Microsoft.VSTS.Common.ResolvedBy",
    "Microsoft.VSTS.Common.ClosedDate",
    "Microsoft.VSTS.Common.ClosedBy",
  ].map((field) => field.toLowerCase()),
);

const managed = (field: string) => MANAGED.has(field.toLowerCase()) || /^WEF_|^System\.(AreaLevel|IterationLevel)\d/i.test(field);
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** A field value as it can be written back: people as their sign-in name, a missing value as empty. */
function writable(value: unknown): unknown {
  if (value === undefined || value === null) return "";
  if (typeof value === "object" && !Array.isArray(value)) {
    const person = value as { uniqueName?: string; displayName?: string };
    if (person.uniqueName || person.displayName) return person.uniqueName || person.displayName;
  }
  return value;
}

/** Which fields a change set and what they were before, ignoring fields Azure DevOps manages. */
export function changedFields(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
): { restore: Record<string, unknown>; changed: Record<string, unknown> } {
  const restore: Record<string, unknown> = {};
  const changed: Record<string, unknown> = {};
  for (const field of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (managed(field) || same(before[field], after[field])) continue;
    restore[field] = writable(before[field]);
    changed[field] = after[field] ?? null;
  }
  return { restore, changed };
}

/** The work items a change touches, or undefined when it can't be undone. */
function workItemIds(name: string, args: ToolArgs): number[] | undefined {
  const ids =
    name === "update_work_item" || name === "sign_off_feature"
      ? [name === "sign_off_feature" ? args.featureId : args.id]
      : name === "update_work_items" || name === "review_test_cases"
        ? Array.isArray(args.ids)
          ? args.ids
          : []
        : (name === "reschedule_work_items" || name === "apply_bulk_changes") && Array.isArray(args.changes ?? args.items)
          ? ((args.changes ?? args.items) as unknown[]).map((item) =>
              item && typeof item === "object" ? (item as ToolArgs).id : undefined,
            )
          : undefined;
  if (!ids) return undefined;
  return [...new Set(ids.map(Number).filter((id) => Number.isSafeInteger(id) && id > 0))].slice(0, 200);
}

const allFields = async (project: AdoProject, ids: number[]) =>
  new Map((await getWorkItemsMany(project, ids, [])).map((item) => [item.id, item.fields]));

/** What a change is about to overwrite, read just before it runs; undefined when it can't be undone. */
export async function snapshotBefore(ctx: AgentContext, name: string, args: ToolArgs): Promise<Snapshot | undefined> {
  const ids = workItemIds(name, args);
  if (ids?.length) return { kind: "workItems", ids, before: await allFields(ctx.project, ids) };
  if (name === "save_wiki_page" && args.mode !== "append") {
    const wiki = await resolveWiki(ctx, args.wiki);
    const path = pagePath(String(args.path ?? ""));
    const page = await findWikiPage(ctx.project, wiki, path);
    // A new page has nothing to go back to.
    return page ? { kind: "wiki", wiki, path, previous: page.content } : undefined;
  }
  return undefined;
}

/** After the change ran: what to put back, or undefined when nothing changed. */
export async function captureUndo(project: AdoProject, snapshot: Snapshot): Promise<UndoRecord | undefined> {
  if (snapshot.kind === "wiki") {
    const page = await findWikiPage(project, snapshot.wiki, snapshot.path);
    if (!page || page.content === snapshot.previous) return undefined;
    return { kind: "wiki", wiki: snapshot.wiki, path: snapshot.path, previous: snapshot.previous, changed: page.content };
  }
  const after = await allFields(project, snapshot.ids);
  const items = snapshot.ids.flatMap((id) => {
    const before = snapshot.before.get(id);
    const now = after.get(id);
    if (!before || !now) return [];
    const diff = changedFields(before, now);
    return Object.keys(diff.restore).length ? [{ id, ...diff }] : [];
  });
  return items.length ? { kind: "workItems", items } : undefined;
}

export interface UndoResult {
  restored: number;
  /** Items or pages someone changed again since, which were left as they are. */
  skipped: number;
  failed: { id: number | string; error: string }[];
}

/** Puts back what the change set, except where someone changed it again since. */
export async function applyUndo(project: AdoProject, record: UndoRecord): Promise<UndoResult> {
  if (record.kind === "wiki") {
    const page = await findWikiPage(project, record.wiki, record.path);
    if (!page || page.content !== record.changed) return { restored: 0, skipped: 1, failed: [] };
    await writeWikiPage(project, record.wiki, record.path, record.previous);
    return { restored: 1, skipped: 0, failed: [] };
  }
  const current = await allFields(
    project,
    record.items.map((item) => item.id),
  );
  const result: UndoResult = { restored: 0, skipped: 0, failed: [] };
  for (const item of record.items) {
    const now = current.get(item.id);
    const fields = Object.fromEntries(Object.entries(item.restore).filter(([field]) => now && same(now[field], item.changed[field])));
    if (!Object.keys(fields).length) {
      result.skipped++;
      continue;
    }
    try {
      await updateWorkItem(project, item.id, fields);
      result.restored++;
    } catch (error) {
      result.failed.push({ id: item.id, error: error instanceof Error ? error.message : String(error) });
    }
  }
  return result;
}
