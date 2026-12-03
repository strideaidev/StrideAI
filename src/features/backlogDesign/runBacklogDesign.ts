// What the Backlog design tools do, loaded on first use so the chat's first download stays small.
// The tools of Backlog design:
// - design_backlog reads the attached document and designs the backlog with the passes; the draft is kept in this
//   browser and the chat gets a short summary and a card that opens the designer.
// - create_backlog creates (or updates) what the person kept in the designer, after one approval and a pre-check.
// - recycle_backlog_items undoes a creation by moving those items to the Recycle Bin, after its own approval.
import {
  AdoProject,
  addWorkItemRelation,
  createWorkItem,
  linkTypeName,
  recycleWorkItem,
  updateWorkItem,
  uploadAttachment,
  WorkItemLink,
  WorkItemRuleError,
  workItemUrl,
} from "../../platform/ado";
import type { ToolContext } from "../../assistant/toolkit";
import { t } from "../../i18n";
import { errorText } from "../../lib/errors";
import { contentLanguageName } from "../oneClick/modelJson";
import { DEFAULT_SCALE } from "../estimate/estimate";
import { checkDraft, draftTotals, matchEarlier, startsExcluded } from "./checks";
import { loadDesignContext, sizingHint } from "./context";
import { buildEntries, Entry, entryCounts, MAX_CREATE } from "./createPlan";
import { documentKey, MAX_DESIGN_CHARS, sectionHashes, splitSections } from "./documentParts";
import { loadDraft, loadDraftText, loadFullText, newDraftId, recordCreated, saveDraft, saveDraftText } from "./draftStore";
import { modelFields } from "./fieldPlan";
import { KEYWORDS } from "./gherkin";
import { Draft, hashText, Role, ROLES } from "./model";
import { designBacklog, estimateCalls } from "./passes";
import { cleanDependencies, suggestSprints } from "./sequence";
import { CONFIRM_ABOVE_CALLS } from "./toolsBacklogDesign";

interface SourceText {
  name: string;
  text: string;
  /** Characters the chat had but the design couldn't read (only when the full text isn't in this browser). */
  cut: boolean;
  suspicious: number;
}

/** The text to design from: every attached document in full (from this browser when it was long), or the text passed. */
async function sourceText(ctx: ToolContext, args: Record<string, unknown>): Promise<SourceText | undefined> {
  const documents = ctx.documents ?? [];
  if (documents.length) {
    let cut = false;
    const texts = await Promise.all(
      documents.map(async (document) => {
        const full =
          document.fence && document.chars > document.text.length ? await loadFullText(document.fence).catch(() => undefined) : undefined;
        if (!full && document.chars > document.text.length) cut = true;
        return documents.length > 1 ? `# ${document.name}\n${full || document.text}` : full || document.text;
      }),
    );
    return {
      name: documents.map((document) => document.name).join(", "),
      text: texts.join("\n\n").slice(0, MAX_DESIGN_CHARS),
      cut,
      suspicious: documents.reduce((sum, document) => sum + (document.flags?.length || 0), 0),
    };
  }
  const text = typeof args.text === "string" ? args.text.trim() : "";
  return text
    ? { name: String(args.source || "").trim() || "Notes", text: text.slice(0, MAX_DESIGN_CHARS), cut: false, suspicious: 0 }
    : undefined;
}

/** The administrators' instructions that apply to the types a design writes. */
function instructionsFor(ctx: ToolContext, types: string[]): string {
  const lines = [ctx.instructions.general.trim()];
  for (const [type, text] of Object.entries(ctx.instructions.perType))
    if (types.some((candidate) => candidate.toLowerCase() === type.toLowerCase()) && text.trim()) lines.push(`${type}: ${text.trim()}`);
  return lines.filter(Boolean).join("\n");
}

const keywordCode = (ctx: ToolContext) => {
  const code = ctx.contentLanguage || ctx.uiLanguage;
  return code && KEYWORDS[code] ? code : "en";
};

export async function design(ctx: ToolContext, args: Record<string, unknown>) {
  const source = await sourceText(ctx, args);
  if (!source) return { error: "Attach a document (Word, PDF, Markdown, text, or a meeting transcript), or pass the text to design from." };
  if (!ctx.complete) return { error: "Designing a backlog needs the AI model; run it from StrideAI." };
  const estimate = estimateCalls(source.text.length);
  const label = String(args.source || "").trim() || source.name;
  if (estimate > CONFIRM_ABOVE_CALLS && args.confirmed !== true)
    return {
      needsConfirmation: true,
      source: label,
      chars: source.text.length,
      estimate,
      args: { ...args, confirmed: true },
      next: "The card asks the person to confirm the size of this design. Don't call design_backlog again yourself; say in one line that it is a large document and the card starts it.",
    };
  const project: AdoProject = ctx.project;
  const key = documentKey(source.name);
  const context = await loadDesignContext(project, { team: typeof args.team === "string" ? args.team : undefined, documentKey: key });
  const sections = splitSections(source.text);
  const roles = context.roles;
  const fields: Partial<Record<Role, ReturnType<typeof modelFields>>> = {};
  for (const role of ROLES) {
    const type = roles[role];
    if (type) fields[role] = modelFields(context.fieldsByType[type] || [], context.skipped[type]);
  }
  const language = contentLanguageName(ctx);
  const keywords = keywordCode(ctx);
  const under = typeof args.underId === "number" && args.underId > 0 ? await underItem(ctx, args.underId) : undefined;
  const result = await designBacklog(ctx.complete, {
    documentName: source.name,
    text: source.text,
    guidance: typeof args.guidance === "string" ? args.guidance : undefined,
    instructions: instructionsFor(
      ctx,
      Object.values(roles).filter((type): type is string => !!type),
    ),
    roles,
    bugs: context.bugs,
    fields,
    remembered: context.remembered,
    language,
    keywords,
    scale: DEFAULT_SCALE,
    sizing: sizingHint(context.recentPoints),
    ...(under ? { under } : {}),
  });

  const draft: Draft = {
    id: newDraftId(),
    projectId: project.id,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    source: { name: source.name, fingerprint: hashText(source.text), sections: sectionHashes(sections), chars: source.text.length },
    language,
    keywords,
    ...(context.team ? { team: { id: context.team.id, name: context.team.name } } : {}),
    ...(context.areaPath ? { areaPath: context.areaPath } : {}),
    roles,
    fieldsByType: context.fieldsByType,
    skipped: context.skipped,
    items: result.items,
    openQuestions: result.openQuestions,
    notes: [
      ...context.notes,
      ...result.notes,
      ...(source.cut ? ["cut"] : []),
      ...(source.suspicious ? [`suspicious:${source.suspicious}`] : []),
    ],
    calls: result.calls,
    ...(context.velocity ? { velocity: context.velocity } : {}),
    ...(context.pointsField ? { pointsField: context.pointsField } : {}),
    ...(under ? { underId: under.id } : {}),
    ...(context.bugs ? { bugsBehavior: context.bugs } : {}),
  };
  // Items under an existing item hang off it.
  if (under) for (const item of draft.items) if (!item.parentRef && item.role !== "testCase") item.existingParentId = under.id;
  // Test cases share their story's list values where the test case type has the same field (Priority, for example).
  const byRef = new Map(draft.items.map((item) => [item.ref, item]));
  for (const item of draft.items) {
    if (item.role !== "testCase" || !item.testsRef) continue;
    const story = byRef.get(item.testsRef);
    const specs = context.fieldsByType[item.type] || [];
    for (const [ref, value] of Object.entries(story?.fields || {}))
      if (specs.some((spec) => spec.ref === ref && spec.kind === "pick" && spec.allowed?.includes(String(value.value))))
        item.fields[ref] = { ...value };
  }
  const stories = draft.items.filter((item) => item.role === "story" || item.role === "bug");
  cleanDependencies(stories);
  const sprints = suggestSprints(stories, context.sprints, context.velocity);
  for (const story of stories) {
    const sprint = sprints.get(story.ref);
    if (sprint) story.sprint = sprint;
  }
  draft.sprints = context.sprints;
  // Created before from this document: unchanged sections stay as they are, changed ones become updates.
  let unchanged = 0;
  let changed = 0;
  if (context.record) {
    for (const item of draft.items) {
      const match = matchEarlier(item, context.record.items);
      if (!match) continue;
      item.existingId = match.id;
      const same = !!item.section && context.record.sections[item.section] === draft.source.sections[item.section];
      if (same) unchanged++;
      else changed++;
      item.reimport = same ? "unchanged" : "changed";
    }
  }
  checkDraft(draft, source.text, context.existing, context.bugs);
  for (const item of draft.items) item.include = item.reimport !== "unchanged" && !startsExcluded(item);
  await saveDraft(draft);
  await saveDraftText(project.id, draft.id, source.text).catch(() => undefined);
  const totals = draftTotals(draft);
  return {
    draftId: draft.id,
    source: label,
    team: draft.team?.name,
    byRole: Object.fromEntries(ROLES.map((role) => [role, draft.items.filter((item) => item.role === role).length])),
    types: roles,
    included: totals.included,
    attention: totals.attention,
    fields: totals.fields,
    openQuestions: draft.openQuestions,
    ...(context.record ? { reimport: { unchanged, changed, record: context.record.name } } : {}),
    outline: draft.items
      .filter((item) => item.role === "epic" || item.role === "feature")
      .slice(0, 40)
      .map((item) => ({ role: item.role, title: item.title })),
    notes: draft.notes,
    calls: draft.calls,
    next: "The backlog is open in the designer card. In one or two sentences, say what you were unsure about (open questions, items to check) and that the person can review and create from the card. Don't list the items.",
  };
}

async function underItem(ctx: ToolContext, id: number): Promise<{ id: number; type: string; role: Role; title: string } | undefined> {
  const output = JSON.parse(await ctx.runTool("get_work_item", { id })) as {
    fields?: Record<string, unknown>;
    type?: string;
    title?: string;
  };
  const type = String(output.type || output.fields?.["System.WorkItemType"] || "");
  const title = String(output.title || output.fields?.["System.Title"] || "");
  if (!type) return undefined;
  const context = await loadDesignContext(ctx.project, { documentKey: "" }).catch(() => undefined);
  const role = (Object.entries(context?.roles || {}).find(([, name]) => name?.toLowerCase() === type.toLowerCase())?.[0] || "epic") as Role;
  return { id, type, role, title };
}

// ---- Creating ----

interface CreatedRow {
  ref: string;
  id: number;
  type: string;
  title: string;
  url: string;
  updated?: boolean;
}

const MAX_PARALLEL_CHECKS = 4;

/** Asks Azure DevOps to validate every new item without creating anything; returns the refused ones. */
async function preCheck(project: AdoProject, entries: Entry[]): Promise<{ ref: string; title: string; problems: string }[]> {
  const refused: { ref: string; title: string; problems: string }[] = [];
  let next = 0;
  const fresh = entries.filter((entry) => !entry.existingId);
  const worker = async () => {
    while (next < fresh.length) {
      const entry = fresh[next++];
      try {
        await createWorkItem(
          project,
          { type: entry.type, fields: { "System.Title": entry.title, ...entry.fields } },
          { validateOnly: true },
        );
      } catch (error) {
        refused.push({
          ref: entry.ref,
          title: entry.title,
          problems:
            error instanceof WorkItemRuleError
              ? error.problems
                  .map(
                    (problem) =>
                      `${problem.name} ${problem.reason}${problem.allowedValues ? ` (${problem.allowedValues.slice(0, 8).join(", ")})` : ""}`,
                  )
                  .join("; ")
              : errorText(error),
        });
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(MAX_PARALLEL_CHECKS, fresh.length) }, worker));
  return refused;
}

export async function create(ctx: ToolContext, args: Record<string, unknown>) {
  const project = ctx.project;
  const draftId = String(args.draftId || "");
  const draft = draftId ? await loadDraft(project.id, draftId) : undefined;
  if (!draft) return { error: t("backlogDraftMissing") };
  const footer = t("backlogFooter", { name: draft.source.name }, ctx.contentLanguage || ctx.uiLanguage);
  const entries = buildEntries(draft, { applySprints: args.applySprints === true, footer });
  if (!entries.length) return { error: t("backlogNothingToCreate") };
  const refused = await preCheck(project, entries);
  const byRef = new Map(draft.items.map((item) => [item.ref, item]));
  for (const item of draft.items) item.flags = item.flags.filter((flag) => flag.kind !== "rules");
  if (refused.length) {
    for (const problem of refused) byRef.get(problem.ref)?.flags.push({ kind: "rules", detail: problem.problems });
    await saveDraft(draft);
    return {
      problem: t("backlogPrecheckFailed", { count: refused.length }),
      refused: refused.slice(0, 40),
      draftId,
      created: [],
    };
  }

  const ids = new Map<string, number>();
  for (const item of draft.items) if (item.createdId ?? item.existingId) ids.set(item.ref, (item.createdId ?? item.existingId)!);
  const created: CreatedRow[] = [];
  const save = () => saveDraft(draft).catch(() => undefined);
  for (const [index, entry] of entries.entries()) {
    try {
      let id: number;
      if (entry.existingId) {
        await updateWorkItem(project, entry.existingId, { "System.Title": entry.title, ...entry.fields });
        id = entry.existingId;
      } else {
        const links: WorkItemLink[] = [];
        const parentId = entry.parentRef ? ids.get(entry.parentRef) : (entry.parentId ?? byRef.get(entry.ref)?.existingParentId);
        if (parentId) links.push({ rel: "parent", id: parentId });
        const testsId = entry.testsRef ? ids.get(entry.testsRef) : entry.testsId;
        if (testsId) links.push({ rel: "tests", id: testsId });
        const saved = await createWorkItem(project, { type: entry.type, fields: { "System.Title": entry.title, ...entry.fields }, links });
        id = saved.id;
      }
      ids.set(entry.ref, id);
      const item = byRef.get(entry.ref);
      if (item) item.createdId = id;
      created.push({
        ref: entry.ref,
        id,
        type: entry.type,
        title: entry.title,
        url: workItemUrl(project, id),
        ...(entry.existingId ? { updated: true } : {}),
      });
      if (index % 10 === 9) await save();
    } catch (error) {
      await save();
      await finish(ctx, draft, created).catch(() => undefined);
      const rest = entries.slice(index);
      return {
        problem: t("backlogCreateStopped", { done: created.length, total: entries.length, title: entry.title, reason: errorText(error) }),
        ...(error instanceof WorkItemRuleError ? { fieldsNeeded: error.problems } : {}),
        draftId,
        created,
        remaining: rest.length,
      };
    }
  }
  // Dependencies once every item exists: the successor gets a Predecessor link.
  const linkFailures: string[] = [];
  for (const entry of entries) {
    const id = ids.get(entry.ref);
    if (!id || entry.existingId) continue;
    const before = [...entry.predecessorRefs.map((ref) => ids.get(ref)), ...entry.predecessorIds].filter(
      (value): value is number => !!value,
    );
    for (const target of [...new Set(before)]) {
      await addWorkItemRelation(
        project,
        id,
        linkTypeName("predecessor"),
        `${project.collectionUri.replace(/\/?$/, "/")}_apis/wit/workItems/${target}`,
      ).catch((error) => linkFailures.push(errorText(error)));
    }
  }
  await finish(ctx, draft, created);
  const counts = entryCounts(entries);
  return {
    ok: true,
    draftId,
    created,
    updatedCount: counts.updated,
    ...(linkFailures.length ? { linkFailures: linkFailures.slice(0, 5) } : {}),
    brief: t("backlogCreatedBrief", { count: counts.created, updated: counts.updated }),
  };
}

/** After creating: the draft remembers the IDs, the project's record learns what came from which section, and the
 * document's text is attached to the top items so anyone can see where they came from. */
async function finish(ctx: ToolContext, draft: Draft, created: CreatedRow[]): Promise<void> {
  await saveDraft(draft);
  if (!created.length) return;
  const byRef = new Map(draft.items.map((item) => [item.ref, item]));
  await recordCreated(
    draft.projectId,
    documentKey(draft.source.name),
    draft.source,
    created.flatMap((row) => {
      const item = byRef.get(row.ref);
      return item
        ? [{ ref: item.ref, role: item.role, title: item.title, ...(item.section ? { section: item.section } : {}), id: row.id }]
        : [];
    }),
  ).catch(() => undefined);
  // The document's text goes on each new top item, so anyone can see what the backlog came from.
  const roots = created.filter((row) => {
    const item = byRef.get(row.ref);
    return !row.updated && item && item.role !== "testCase" && !item.parentRef && !item.existingParentId;
  });
  if (!roots.length) return;
  const text = await loadDraftText(draft.projectId, draft.id).catch(() => undefined);
  if (!text) return;
  const fileName = `${
    draft.source.name
      .replace(/\.[a-z0-9]{1,5}$/i, "")
      .replace(/[\\/:*?"<>|]+/g, " ")
      .trim()
      .slice(0, 80) || "document"
  }.txt`;
  const uploaded = await uploadAttachment(ctx.project, fileName, new Blob([text], { type: "text/plain" })).catch(() => undefined);
  if (!uploaded?.url) return;
  for (const row of roots.slice(0, 20))
    await addWorkItemRelation(ctx.project, row.id, "AttachedFile", uploaded.url, { comment: t("backlogAttachmentComment") }).catch(
      () => undefined,
    );
}

export async function recycle(ctx: ToolContext, args: Record<string, unknown>) {
  const ids = (Array.isArray(args.ids) ? args.ids : [])
    .map(Number)
    .filter((id) => Number.isSafeInteger(id) && id > 0)
    .slice(0, MAX_CREATE);
  if (!ids.length) return { error: "No work items to move to the Recycle Bin." };
  const moved: number[] = [];
  const failed: { id: number; error: string }[] = [];
  // Children first, so a parent never waits on its own children.
  for (const id of [...ids].reverse()) {
    try {
      await recycleWorkItem(ctx.project, id);
      moved.push(id);
    } catch (error) {
      failed.push({ id, error: errorText(error) });
    }
  }
  const draft = typeof args.draftId === "string" ? await loadDraft(ctx.project.id, args.draftId) : undefined;
  if (draft) {
    for (const item of draft.items) if (item.createdId && moved.includes(item.createdId) && !item.existingId) delete item.createdId;
    await saveDraft(draft);
  }
  return {
    ok: !failed.length,
    moved: moved.length,
    ...(failed.length ? { failed: failed.slice(0, 20), problem: t("backlogRecycleFailed", { count: failed.length }) } : {}),
    brief: t("backlogRecycledBrief", { count: moved.length }),
  };
}
