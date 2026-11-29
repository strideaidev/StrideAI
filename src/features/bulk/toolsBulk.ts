import { addWorkItemComment, getFieldDefinitions, getWorkItemsMany, personName, updateWorkItem, workItemUrl } from "../../platform/ado";
import { defineTool, ToolDefinition } from "../../assistant/chatClient";
import { AgentContext, htmlToText, ToolArgs, ToolModule } from "../../assistant/toolkit";
import { selectBacklogItems } from "../../assistant/tools/backlog";
import { t } from "../../i18n";
import { BulkChange, cleanChanges, cleanPlan, MAX_BULK_ITEMS, mergeTags, summarizeChanges } from "./bulk";

export const PLAN_BULK = "plan_bulk_run";
export const REVIEW_BULK = "review_bulk_run";
export const APPLY_BULK = "apply_bulk_changes";

const selection = {
  team: { type: "string", description: "Team name. Defaults to the current team." },
  scope: { type: "string", enum: ["backlog", "sprint", "ids", "query"], description: "backlog (default), sprint, ids, or query." },
  sprint: { type: "string", description: "For scope sprint: current (default), previous, next, or a sprint name." },
  ids: { type: "array", items: { type: "integer" }, description: `For scope ids: the work items (up to ${MAX_BULK_ITEMS}).` },
  wiql: { type: "string", description: "For scope query: a WIQL query selecting the items." },
};

const TOOLS: ToolDefinition[] = [
  defineTool(
    PLAN_BULK,
    `Bulk Run, step 1: apply one instruction to many work items, for example 'translate titles to English', 'add acceptance criteria where missing', 'set Priority from the description', 'tag items that mention GDPR', or 'comment what each item is missing'. Say which fields the run may change, whether it may comment, and whether it may change tags; the user approves only those kinds of changes. Returns the items' content so you can work out a change per item, then call ${REVIEW_BULK}. Up to ${MAX_BULK_ITEMS} items.`,
    {
      instruction: { type: "string", description: "What to do with each item, in the user's words." },
      fields: {
        type: "array",
        items: { type: "string" },
        description: "Field reference names the run may change, for example System.Title or Microsoft.VSTS.Common.Priority.",
      },
      comments: { type: "boolean", description: "Whether the run may post a comment on items." },
      tags: { type: "boolean", description: "Whether the run may add or remove tags." },
      ...selection,
    },
    ["instruction"],
  ),
  defineTool(
    REVIEW_BULK,
    `Bulk Run, step 2: hands in the change you worked out for each item from ${PLAN_BULK}: the new field values, a comment, tags to add or remove, and a one-line reason. Items with nothing to change get skipped: true. The user sees a dry-run table, unticks what they don't want, and applies the rest in one approval; don't list the changes in text.`,
    {
      runId: { type: "string", description: "The runId from step 1." },
      changes: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "integer" },
            fields: { type: "object", additionalProperties: true },
            comment: { type: "string" },
            addTags: { type: "array", items: { type: "string" } },
            removeTags: { type: "array", items: { type: "string" } },
            reason: { type: "string" },
            skipped: { type: "boolean" },
          },
          required: ["id", "reason"],
        },
      },
    },
    ["runId", "changes"],
  ),
  defineTool(
    APPLY_BULK,
    "Applies the reviewed Bulk Run changes: different field values per item, comments, and tags. The user must approve it; the review card offers this, so don't call it yourself.",
    {
      summary: { type: "string" },
      changes: { type: "array", items: { type: "object", additionalProperties: true } },
    },
    ["summary", "changes"],
  ),
];

/** The plans of this page, so the review can only use fields and items the plan allowed. */
const plans = new Map<string, { plan: ReturnType<typeof cleanPlan>; ids: Set<number>; titles: Map<number, string> }>();

export const bulkTools: ToolModule = {
  tools: TOOLS,
  writeTools: { [APPLY_BULK]: "workItemsUpdated" },
  label(name, args) {
    if (name === PLAN_BULK) return t("toolBulkPlan");
    if (name === REVIEW_BULK) return t("toolBulkReview", { count: Array.isArray(args.changes) ? args.changes.length : 0 });
    if (name === APPLY_BULK) return String(args.summary || t("toolBulkApply"));
    return undefined;
  },
  async run(ctx, name, args) {
    if (name === PLAN_BULK) return plan(ctx, args);
    if (name === REVIEW_BULK) return review(ctx, args);
    if (name === APPLY_BULK) return apply(ctx, args);
    return undefined;
  },
};

async function plan(ctx: AgentContext, args: ToolArgs) {
  const cleaned = cleanPlan(args);
  if (!cleaned.instruction) return { error: "Say what to do with each item." };
  if (!cleaned.fields.length && !cleaned.comments && !cleaned.tags)
    return { error: "Say what the run may change: fields, comments, or tags." };
  const selected = await selectBacklogItems(ctx, args);
  if (selected.error) return selected.error;
  const ids = selected.itemIds.slice(0, MAX_BULK_ITEMS);
  if (!ids.length) return { checked: 0, note: "No matching work items." };
  const definitions = await getFieldDefinitions(ctx.project).catch(() => new Map());
  const has = (field: string) => definitions.has(field.toLowerCase());
  const extra = cleaned.fields.filter((field) => !field.startsWith("System.") || has(field));
  const fields = [
    "System.Id",
    "System.Title",
    "System.WorkItemType",
    "System.State",
    "System.AssignedTo",
    "System.Tags",
    "System.Description",
    "Microsoft.VSTS.Common.AcceptanceCriteria",
    "Microsoft.VSTS.Common.Priority",
    ...extra,
  ].filter((field, index, all) => all.indexOf(field) === index && (field.startsWith("System.") || has(field)));
  const items = await getWorkItemsMany(ctx.project, ids, fields);
  const runId = `run-${Date.now().toString(36)}`;
  plans.set(runId, {
    plan: cleaned,
    ids: new Set(items.map((item) => item.id)),
    titles: new Map(items.map((item) => [item.id, String(item.fields["System.Title"] || "")])),
  });
  return {
    runId,
    instruction: cleaned.instruction,
    mayChange: { fields: cleaned.fields, comments: cleaned.comments, tags: cleaned.tags },
    team: selected.teamInfo.name,
    scope: selected.scope,
    checked: items.length,
    skipped: selected.itemIds.length - ids.length,
    items: items.map((item) => ({
      id: item.id,
      type: item.fields["System.WorkItemType"],
      title: item.fields["System.Title"],
      state: item.fields["System.State"],
      assignedTo: personName(item.fields["System.AssignedTo"]) || undefined,
      tags: item.fields["System.Tags"] || undefined,
      priority: item.fields["Microsoft.VSTS.Common.Priority"],
      description: htmlToText(item.fields["System.Description"], 1200),
      acceptanceCriteria: htmlToText(item.fields["Microsoft.VSTS.Common.AcceptanceCriteria"], 800) || undefined,
      current: Object.fromEntries(cleaned.fields.map((field) => [field, item.fields[field]])),
    })),
    next: `Work out the change for every item following the instruction, using only the allowed fields${cleaned.comments ? ", comments" : ""}${cleaned.tags ? ", tags" : ""}, then call ${REVIEW_BULK} with runId '${runId}'. Give each item a one-line reason; mark items that need nothing as skipped. Don't list the changes in text.`,
  };
}

async function review(ctx: AgentContext, args: ToolArgs) {
  const known = plans.get(String(args.runId || ""));
  if (!known) return { error: `Unknown runId. Call ${PLAN_BULK} first and use the runId it returns.` };
  const { changes, issues } = cleanChanges(args.changes, known.plan, known.ids);
  if (!changes.length) return { error: "No changes for items of this run." };
  const current = await getWorkItemsMany(
    ctx.project,
    changes.map((change) => change.id),
    ["System.Id", "System.Title", "System.Tags", ...known.plan.fields],
  ).catch(() => []);
  const byId = new Map(current.map((item) => [item.id, item]));
  return {
    runId: args.runId,
    instruction: known.plan.instruction,
    mayChange: { fields: known.plan.fields, comments: known.plan.comments, tags: known.plan.tags },
    summary: summarizeChanges(changes),
    issues,
    changes: changes.map((change) => {
      const item = byId.get(change.id);
      return {
        ...change,
        title: item?.fields["System.Title"] || known.titles.get(change.id) || `#${change.id}`,
        url: workItemUrl(ctx.project, change.id),
        before: Object.fromEntries(Object.keys(change.fields).map((field) => [field, item?.fields[field]])),
        currentTags: item?.fields["System.Tags"] || "",
      };
    }),
    next: "The dry run is shown as a table the user can edit and apply with one approval. In text, say what you were unsure about; don't repeat the changes.",
  };
}

async function apply(ctx: AgentContext, args: ToolArgs) {
  const changes = (Array.isArray(args.changes) ? args.changes : []) as BulkChange[];
  const done: { id: number; fields: number; comment: boolean; tags: boolean }[] = [];
  const failed: { id: number; error: string }[] = [];
  for (const change of changes.slice(0, MAX_BULK_ITEMS)) {
    const id = Number(change.id);
    if (!Number.isSafeInteger(id) || id < 1) continue;
    try {
      const fields: Record<string, unknown> = { ...(change.fields && typeof change.fields === "object" ? change.fields : {}) };
      const tagChange = !!(change.addTags?.length || change.removeTags?.length);
      if (tagChange) {
        const [item] = await getWorkItemsMany(ctx.project, [id], ["System.Id", "System.Tags"]);
        fields["System.Tags"] = mergeTags(item?.fields["System.Tags"], change.addTags, change.removeTags);
      }
      if (Object.keys(fields).length) await updateWorkItem(ctx.project, id, fields);
      if (change.comment) await addWorkItemComment(ctx.project, id, change.comment);
      done.push({ id, fields: Object.keys(fields).length, comment: !!change.comment, tags: tagChange });
    } catch (error) {
      failed.push({ id, error: error instanceof Error ? error.message : String(error) });
    }
  }
  return {
    summary: String(args.summary || ""),
    updated: done.length,
    failed,
    items: done.map((entry) => ({ ...entry, url: workItemUrl(ctx.project, entry.id) })),
  };
}
