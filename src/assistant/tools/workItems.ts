import {
  addWorkItemComment,
  createWorkItem,
  FieldDefinition,
  findSavedQuery,
  getFieldDefinitions,
  getWorkItem,
  getWorkItemComments,
  getWorkItemsBatch,
  getWorkItemTypeFields,
  listWorkItemTypes,
  personName,
  queryByWiql,
  savedQueryUrl,
  saveQuery,
  searchWorkItems,
  SUMMARY_FIELDS,
  testParameterFields,
  updateWorkItem,
  WorkItemRuleError,
  AdoProject,
  SavedWorkItem,
  WorkItem,
  WorkItemLink,
  workItemUrl,
} from "../../platform/ado";
import { textMark } from "../../lib/textMark";
import {
  AgentContext,
  brief,
  findTeam,
  htmlToText,
  isCustomField,
  optionalString,
  requireId,
  requireString,
  summarize,
  ToolArgs,
  ToolModule,
} from "../toolkit";
import { t } from "../../i18n";
import { errorText } from "../../lib/errors";
import { listNotes, saveNote } from "../../platform/cache";

import { DEFINITIONS, QUERY_DETAIL_LIMIT, QUERY_LIMIT } from "./definitions/workItems";
import { parseTestSteps, PlannedItem, readNewItems } from "./shared";

export const workItemTools: ToolModule = { ...DEFINITIONS, run: runWorkItemTool };

async function runWorkItemTool(ctx: AgentContext, name: string, args: ToolArgs): Promise<unknown> {
  const { project } = ctx;
  switch (name) {
    case "get_work_item": {
      const id = requireId(args.id);
      const [item, comments, definitions] = await Promise.all([
        getWorkItem(project, id),
        getWorkItemComments(project, id).catch(() => []),
        getFieldDefinitions(project).catch(() => new Map<string, FieldDefinition>()),
      ]);
      const links = relationSummary(item);
      const children = links.children.length ? await getWorkItemsBatch(project, links.children.slice(0, 50)).catch(() => []) : [];
      return {
        ...summarize(project, item),
        description: htmlToText(item.fields["System.Description"]),
        acceptanceCriteria: htmlToText(item.fields["Microsoft.VSTS.Common.AcceptanceCriteria"]),
        reproSteps: htmlToText(item.fields["Microsoft.VSTS.TCM.ReproSteps"]),
        testSteps: parseTestSteps(item.fields["Microsoft.VSTS.TCM.Steps"]),
        otherFields: otherFields(item, definitions),
        links,
        children: children.map((child) => summarize(project, child)),
        recentComments: comments.map((comment) => ({ ...comment, text: htmlToText(comment.text, 1500) })),
      };
    }
    case "search_work_items": {
      const items = await searchWorkItems(project, {
        text: optionalString(args.text),
        type: optionalString(args.type),
        state: optionalString(args.state),
        assignedToMe: args.assignedToMe === true,
        activeOnly: args.activeOnly === true,
        top: typeof args.top === "number" ? args.top : undefined,
      });
      return { count: items.length, items: items.map((item) => summarize(project, item)) };
    }
    case "run_query":
      return runQuery(ctx, args);
    case "update_work_items":
      return updateWorkItems(ctx, args);
    case "save_query": {
      const name = requireString(args.name, "name");
      const wiql = requireString(args.wiql, "wiql");
      const folder = optionalString(args.folder) || "My Queries";
      const saved = await saveQuery(project, folder, name, wiql);
      return {
        ok: true,
        name: saved.name,
        path: saved.path,
        url: savedQueryUrl(project, saved.id),
        replaced: saved.replaced,
        ...(/^my queries/i.test(saved.path)
          ? {
              note: "Saved under My Queries: only this person sees it, and it can't be added to a dashboard. Save it under Shared Queries for dashboards.",
            }
          : {}),
      };
    }
    case "list_work_item_types": {
      const types = await listWorkItemTypes(project);
      return types.map((type) => ({
        name: type.name,
        description: type.description || undefined,
        states: (type.states || []).map((state) => (state.category ? `${state.name} (${state.category})` : state.name)),
      }));
    }
    case "get_work_item_type_fields": {
      const type = requireString(args.type, "type");
      const [fields, definitions] = await Promise.all([
        getWorkItemTypeFields(project, type),
        getFieldDefinitions(project).catch(() => new Map<string, FieldDefinition>()),
      ]);
      return {
        type,
        fields: fields
          .filter((field) => !READ_ONLY_FIELDS.has(field.referenceName) && !field.referenceName.startsWith("WEF_"))
          .map((field) => {
            const definition = definitions.get(field.referenceName.toLowerCase());
            return {
              referenceName: field.referenceName,
              name: field.name,
              type: definition?.isIdentity ? "identity" : definition?.type,
              custom: isCustomField(field.referenceName) || undefined,
              description: definition?.description || undefined,
              required: field.alwaysRequired || undefined,
              allowedValues: field.allowedValues?.length ? field.allowedValues.slice(0, 60) : undefined,
              defaultValue: field.defaultValue ?? undefined,
              help: field.helpText || undefined,
            };
          }),
      };
    }
    case "add_work_item_comment": {
      const id = requireId(args.id);
      const text = requireString(args.text, "text");
      const footer = t("commentFooter", { name: ctx.userName }, ctx.contentLanguage || ctx.uiLanguage);
      const comment = await addWorkItemComment(project, id, `${text}\n\n${footer}`);
      return { ok: true, workItemId: id, commentId: comment.id, url: workItemUrl(project, id) };
    }
    case "create_work_items":
      return createWorkItems(ctx, readNewItems(args));
    case "update_work_item": {
      const id = requireId(args.id);
      const fields = args.fields && typeof args.fields === "object" ? (args.fields as Record<string, unknown>) : {};
      if (!Object.keys(fields).length) throw new Error("No fields to update were provided.");
      await refuseStale(project, id, args.unchanged);
      const updated = await updateWorkItem(project, id, fields);
      await rememberFieldValues(project, String(updated.fields["System.WorkItemType"] || ""), fields);
      return {
        ok: true,
        id,
        url: workItemUrl(project, id),
        state: updated.fields["System.State"],
        title: updated.fields["System.Title"],
        filledByRules: updated.filledByRules,
      };
    }
    default:
      return undefined;
  }
}

/**
 * A card that builds a field's new value from the text it read earlier (text added after what was there) passes
 * `unchanged`: the mark of each such field as it was read. When a field was edited since, writing would replace that
 * edit with the old text, so nothing is written and the person is told to read the item again.
 */
async function refuseStale(project: AdoProject, id: number, unchanged: unknown): Promise<void> {
  if (!unchanged || typeof unchanged !== "object") return;
  const marks = Object.entries(unchanged as Record<string, unknown>).filter(([, mark]) => typeof mark === "string");
  if (!marks.length) return;
  const current = await getWorkItem(project, id);
  const edited = marks.filter(([field, mark]) => textMark(String(current.fields[field] ?? "")) !== mark).map(([field]) => field);
  if (edited.length)
    throw new Error(
      `#${id} was edited after it was checked (${edited.join(", ")}), so nothing was written: the change would have replaced that edit. Check the item again and apply the fixes to its current text.`,
    );
}

const READ_ONLY_FIELDS = new Set([
  "System.Id",
  "System.Rev",
  "System.AuthorizedDate",
  "System.RevisedDate",
  "System.CreatedDate",
  "System.CreatedBy",
  "System.ChangedDate",
  "System.ChangedBy",
  "System.AuthorizedAs",
  "System.PersonId",
  "System.Watermark",
  "System.TeamProject",
  "System.NodeName",
  "System.AreaId",
  "System.IterationId",
  "System.WorkItemType",
  "System.CommentCount",
  "System.BoardColumn",
  "System.BoardColumnDone",
  "System.BoardLane",
  "System.ExternalLinkCount",
  "System.HyperLinkCount",
  "System.AttachedFileCount",
  "System.RelatedLinkCount",
  "System.RemoteLinkCount",
  "System.AreaLevel1",
  "System.AreaLevel2",
  "System.AreaLevel3",
  "System.IterationLevel1",
  "System.IterationLevel2",
  "System.IterationLevel3",
  "System.Parent",
]);
const SHOWN_FIELDS = new Set([
  "System.Title",
  "System.State",
  "System.AssignedTo",
  "System.AreaPath",
  "System.IterationPath",
  "System.Description",
  "Microsoft.VSTS.Common.AcceptanceCriteria",
  "Microsoft.VSTS.TCM.ReproSteps",
  "Microsoft.VSTS.TCM.Steps",
  "System.History",
]);

function otherFields(item: WorkItem, definitions: Map<string, FieldDefinition>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(item.fields)) {
    if (SHOWN_FIELDS.has(name) || READ_ONLY_FIELDS.has(name) || name.startsWith("WEF_") || value === null || value === "") continue;
    const display = displayValue(value, 1500);
    if (display === undefined) continue;
    const label = definitions.get(name.toLowerCase())?.name;
    result[label && label !== name ? `${label} (${name})` : name] = display;
  }
  result["System.CreatedBy"] = personName(item.fields["System.CreatedBy"]);
  result["System.CreatedDate"] = item.fields["System.CreatedDate"];
  return result;
}

function displayValue(value: unknown, maxLength: number): unknown {
  if (typeof value === "string") return /<[a-z][\s\S]*>/i.test(value) ? htmlToText(value, maxLength) : value.slice(0, maxLength);
  if (typeof value === "number" || typeof value === "boolean") return value;
  return personName(value) || undefined;
}

const BULK_LIMIT = 200;

async function updateWorkItems(ctx: AgentContext, args: ToolArgs) {
  const { project } = ctx;
  const ids = [...new Set((Array.isArray(args.ids) ? args.ids : []).map(requireId))];
  if (!ids.length) throw new Error("ids must contain at least one work item ID.");
  if (ids.length > BULK_LIMIT) throw new Error(`Update at most ${BULK_LIMIT} work items at a time.`);
  const fields =
    args.fields && typeof args.fields === "object" && !Array.isArray(args.fields) ? (args.fields as Record<string, unknown>) : {};
  if (!Object.keys(fields).length) throw new Error("fields must set at least one field.");
  const updated = new Map<number, SavedWorkItem>();
  const failed: { id: number; error: string }[] = [];
  let next = 0;
  const worker = async () => {
    while (next < ids.length) {
      const id = ids[next++];
      try {
        updated.set(id, await updateWorkItem(project, id, fields));
      } catch (error) {
        failed.push({ id, error: errorText(error), ...(error instanceof WorkItemRuleError ? { fieldsNeeded: error.problems } : {}) });
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(5, ids.length) }, worker));
  for (const type of new Set([...updated.values()].map((item) => String(item.fields["System.WorkItemType"] || "")))) {
    await rememberFieldValues(project, type, fields);
  }
  const items = ids.flatMap((id) => {
    const item = updated.get(id);
    return item ? [{ ...brief(item), iteration: item.fields["System.IterationPath"], filledByRules: item.filledByRules }] : [];
  });
  return {
    ok: !failed.length,
    updatedCount: items.length,
    failedCount: failed.length || undefined,
    fields,
    items: items.slice(0, 80),
    failed: failed.length ? failed.slice(0, 50) : undefined,
  };
}

const SUMMARY_FIELD_SET = new Set(SUMMARY_FIELDS);

async function runQuery(ctx: AgentContext, args: ToolArgs) {
  const { project } = ctx;
  const savedName = optionalString(args.savedQuery);
  let wiql = optionalString(args.wiql);
  let saved: { name: string; path: string; url: string } | undefined;
  if (savedName) {
    const query = await findSavedQuery(project, savedName);
    if (!query?.wiql) throw new Error(`Saved query '${savedName}' was not found.`);
    wiql = query.wiql;
    saved = { name: query.name, path: query.path, url: savedQueryUrl(project, query.id) };
  }
  if (!wiql) throw new Error("Provide wiql or savedQuery.");
  const team = optionalString(args.team) ? await findTeam(project, args.team) : await findTeam(project, undefined).catch(() => undefined);

  const result = await queryByWiql(project, wiql, team, QUERY_LIMIT);
  const relations = (result.workItemRelations || []).filter((relation) => relation.target);
  const ids = result.workItems?.length
    ? result.workItems.map((item) => item.id)
    : [...new Set(relations.flatMap((relation) => [relation.source?.id, relation.target?.id]))].filter(
        (id): id is number => typeof id === "number",
      );
  const columns = (result.columns || [])
    .filter((column) => !column.referenceName.startsWith("System.Links.") && !SUMMARY_FIELD_SET.has(column.referenceName))
    .slice(0, 12);
  const details = await getWorkItemsBatch(project, ids.slice(0, QUERY_DETAIL_LIMIT), [
    ...SUMMARY_FIELDS,
    ...columns.map((column) => column.referenceName),
  ]);
  const byId = new Map(details.map((item) => [item.id, item]));

  return {
    savedQuery: saved,
    team: team?.name,
    wiql,
    queryType: result.queryType,
    count: ids.length,
    moreAvailable: ids.length >= QUERY_LIMIT || undefined,
    items: ids.slice(0, QUERY_DETAIL_LIMIT).flatMap((id) => {
      const item = byId.get(id);
      if (!item) return [];
      const extra: Record<string, unknown> = {};
      for (const column of columns) {
        const value = displayValue(item.fields[column.referenceName], 300);
        if (value !== undefined && value !== "") extra[column.name] = value;
      }
      return [{ ...summarize(project, item), ...extra }];
    }),
    otherIds: ids.length > QUERY_DETAIL_LIMIT ? ids.slice(QUERY_DETAIL_LIMIT, 300) : undefined,
    links: relations.length
      ? relations
          .slice(0, 200)
          .map((relation) => ({ source: relation.source?.id, target: relation.target?.id, type: relation.rel || undefined }))
      : undefined,
  };
}

async function createWorkItems(ctx: AgentContext, items: PlannedItem[]) {
  const { project } = ctx;
  const created: { ref?: string; id: number; type: string; title: string; url: string; filledByRules?: Record<string, unknown> }[] = [];
  const byRef = new Map<string, WorkItem>();
  const inherited = new Map<number, Record<string, unknown>>();
  const fieldsOf = async (id: number) => {
    if (!inherited.has(id)) inherited.set(id, (await getWorkItem(project, id)).fields);
    return inherited.get(id) || {};
  };

  for (const [index, item] of items.entries()) {
    try {
      const parent = item.parentRef ? byRef.get(item.parentRef) : undefined;
      if (item.parentRef && !parent) throw new Error(`parentRef '${item.parentRef}' does not match an earlier created item.`);
      const parentId = parent?.id ?? item.parentId;
      const fields: Record<string, unknown> = { "System.Title": item.title, ...item.fields };
      if (item.steps?.length) fields["Microsoft.VSTS.TCM.Steps"] = item.steps;
      if (item.parameters) Object.assign(fields, testParameterFields(item.parameters));
      const source = parent ? parent.fields : parentId ? await fieldsOf(parentId) : item.testsId ? await fieldsOf(item.testsId) : undefined;
      for (const key of ["System.AreaPath", "System.IterationPath"]) {
        if (source && fields[key] === undefined && source[key]) fields[key] = source[key];
      }
      const links: WorkItemLink[] = [];
      if (parentId) links.push({ rel: "parent", id: parentId });
      if (item.testsId) links.push({ rel: "tests", id: item.testsId });
      for (const id of item.relatedIds || []) if (id !== parentId && id !== item.testsId) links.push({ rel: "related", id });
      for (const id of new Set((item.steps || []).map((step) => step.sharedStepsId || 0))) if (id) links.push({ rel: "sharedSteps", id });
      const workItem = await createWorkItem(project, { type: item.type, fields, links });
      await rememberFieldValues(project, item.type, fields);
      if (item.ref) byRef.set(item.ref, workItem);
      created.push({
        ref: item.ref,
        id: workItem.id,
        type: item.type,
        title: item.title,
        url: workItemUrl(project, workItem.id),
        filledByRules: workItem.filledByRules,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        error: `Created ${created.length} of ${items.length} items, then failed on "${item.title}": ${message}`,
        ...(error instanceof WorkItemRuleError ? { fieldsNeeded: error.problems } : {}),
        created,
        notCreated: items.slice(index).map((rest) => rest.title),
      };
    }
  }
  return { ok: true, created, url: created.length === 1 ? created[0].url : undefined };
}

function relationSummary(item: WorkItem) {
  const idOf = (url: string) => Number(url.split("/").pop());
  const byType = (rel: string) => (item.relations || []).filter((relation) => relation.rel === rel).map((relation) => idOf(relation.url));
  return {
    parent: byType("System.LinkTypes.Hierarchy-Reverse"),
    children: byType("System.LinkTypes.Hierarchy-Forward"),
    related: byType("System.LinkTypes.Related"),
    pullRequestsAndCommits: (item.relations || []).filter((relation) => relation.rel === "ArtifactLink").length,
  };
}

const FIELD_VALUES_TOPIC = "Field values: ";

/**
 * Keeps the list values last used on custom fields as one saved note per type, so later chats propose them
 * instead of asking again. Only values from a field's allowed list: notes reach the prompt, so free text could
 * carry instructions, and people or states change too often to remember.
 */
async function rememberFieldValues(project: AdoProject, type: string, fields: Record<string, unknown>): Promise<void> {
  const candidates = Object.entries(fields).filter(([field, value]) => isCustomField(field) && typeof value === "string");
  if (!type || !candidates.length) return;
  const known = await getWorkItemTypeFields(project, type).catch(() => []);
  const picked = candidates.filter(([field, value]) =>
    known.some((candidate) => candidate.referenceName === field && candidate.allowedValues?.includes(String(value))),
  );
  if (!picked.length) return;
  const topic = `${FIELD_VALUES_TOPIC}${type}`.slice(0, 40);
  const existing = listNotes(project.id).find((note) => note.topic === topic);
  // shortcut: values are kept as "Ref=Value; ..." text, so a list value containing ";" or "=" is not remembered.
  const values = new Map([...(existing?.text || "").matchAll(/([^\s;=]+)=([^;]+)/g)].map((match) => [match[1], match[2].trim()]));
  for (const [field, value] of picked) if (!/[;=]/.test(String(value))) values.set(field, String(value));
  const text = [...values]
    .map(([field, value]) => `${field}=${value}`)
    .join("; ")
    .slice(0, 500);
  saveNote(project.id, text, topic, existing?.id);
}
