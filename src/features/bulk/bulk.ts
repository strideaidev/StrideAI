// Bulk Run: one instruction applied to many work items, reviewed as a dry run, applied in one approval.

export const MAX_BULK_ITEMS = 60;
const PROTECTED_FIELDS = new Set([
  "system.id",
  "system.rev",
  "system.workitemtype",
  "system.teamproject",
  "system.createddate",
  "system.createdby",
  "system.changeddate",
  "system.changedby",
  "system.areaid",
  "system.iterationid",
]);

export interface BulkChange {
  id: number;
  /** Field reference name to new value; only fields the plan allowed. */
  fields: Record<string, unknown>;
  /** A comment to post, Markdown. */
  comment?: string;
  addTags?: string[];
  removeTags?: string[];
  /** The model's one-line reason, shown in the review table. */
  reason: string;
  /** Set when the model proposed nothing for the item. */
  skipped?: boolean;
}

export interface BulkPlan {
  instruction: string;
  /** Fields the run may change; empty means none. */
  fields: string[];
  comments: boolean;
  tags: boolean;
}

export function cleanPlan(raw: Record<string, unknown>): BulkPlan {
  const fields = (Array.isArray(raw.fields) ? raw.fields : [])
    .map((field) => String(field).trim())
    .filter(
      (field) => /^[A-Za-z][\w.]*$/.test(field) && !PROTECTED_FIELDS.has(field.toLowerCase()) && field.toLowerCase() !== "system.tags",
    )
    .slice(0, 8);
  return {
    instruction: String(raw.instruction || "")
      .trim()
      .slice(0, 2000),
    fields: [...new Set(fields)],
    comments: raw.comments === true,
    tags: raw.tags === true,
  };
}

const tagList = (value: unknown) =>
  Array.isArray(value) ? [...new Set(value.map((tag) => String(tag).trim().replace(/;/g, "")).filter(Boolean))].slice(0, 10) : undefined;

/** Keeps only the changes the plan allows and the items that were in the run. */
export function cleanChanges(raw: unknown, plan: BulkPlan, allowedIds: ReadonlySet<number>): { changes: BulkChange[]; issues: string[] } {
  const issues: string[] = [];
  const changes: BulkChange[] = [];
  const seen = new Set<number>();
  const allowedFields = new Map(plan.fields.map((field) => [field.toLowerCase(), field]));
  for (const entry of Array.isArray(raw) ? raw : []) {
    if (!entry || typeof entry !== "object") continue;
    const source = entry as Record<string, unknown>;
    const id = Number(source.id);
    if (!Number.isSafeInteger(id) || id < 1 || seen.has(id)) continue;
    if (!allowedIds.has(id)) {
      issues.push(`#${id} was not part of the run and was ignored.`);
      continue;
    }
    seen.add(id);
    const fields: Record<string, unknown> = {};
    const wanted =
      source.fields && typeof source.fields === "object" && !Array.isArray(source.fields) ? (source.fields as Record<string, unknown>) : {};
    for (const [key, value] of Object.entries(wanted)) {
      const allowed = allowedFields.get(key.toLowerCase());
      if (!allowed) {
        issues.push(`#${id}: "${key}" is not one of the fields this run may change; dropped.`);
        continue;
      }
      if (value === undefined) continue;
      fields[allowed] = typeof value === "string" ? value.slice(0, 20_000) : value;
    }
    const comment =
      plan.comments && typeof source.comment === "string" && source.comment.trim() ? source.comment.trim().slice(0, 8000) : undefined;
    if (!plan.comments && source.comment) issues.push(`#${id}: comments are not part of this run; dropped.`);
    const addTags = plan.tags ? tagList(source.addTags) : undefined;
    const removeTags = plan.tags ? tagList(source.removeTags) : undefined;
    if (!plan.tags && (source.addTags || source.removeTags)) issues.push(`#${id}: tags are not part of this run; dropped.`);
    const empty = !Object.keys(fields).length && !comment && !addTags?.length && !removeTags?.length;
    changes.push({
      id,
      fields,
      ...(comment ? { comment } : {}),
      ...(addTags?.length ? { addTags } : {}),
      ...(removeTags?.length ? { removeTags } : {}),
      reason: String(source.reason || "")
        .trim()
        .slice(0, 300),
      ...(empty ? { skipped: true } : {}),
    });
    if (changes.length >= MAX_BULK_ITEMS) break;
  }
  return { changes, issues };
}

/** The tags an item ends up with after adding and removing, as the field expects them. */
export function mergeTags(current: unknown, add: string[] = [], remove: string[] = []): string {
  const existing = String(current || "")
    .split(";")
    .map((tag) => tag.trim())
    .filter(Boolean);
  const lower = new Set(remove.map((tag) => tag.toLowerCase()));
  const kept = existing.filter((tag) => !lower.has(tag.toLowerCase()));
  for (const tag of add) if (!kept.some((item) => item.toLowerCase() === tag.toLowerCase())) kept.push(tag);
  return kept.join("; ");
}

export interface BulkSummary {
  items: number;
  changed: number;
  skipped: number;
  fieldChanges: number;
  comments: number;
  tagChanges: number;
}

export function summarizeChanges(changes: BulkChange[]): BulkSummary {
  const active = changes.filter((change) => !change.skipped);
  return {
    items: changes.length,
    changed: active.length,
    skipped: changes.length - active.length,
    fieldChanges: active.reduce((sum, change) => sum + Object.keys(change.fields).length, 0),
    comments: active.filter((change) => change.comment).length,
    tagChanges: active.filter((change) => change.addTags?.length || change.removeTags?.length).length,
  };
}
