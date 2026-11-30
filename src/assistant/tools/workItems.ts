import {
  addWorkItemComment,
  cleanTestParameters,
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
  TestParameters,
  testParameterFields,
  TestStep,
  updateWorkItem,
  WorkItemRuleError,
  AdoProject,
  SavedWorkItem,
  WorkItem,
  WorkItemLink,
  workItemUrl,
} from "../../platform/ado";
import { defineTool, ToolDefinition } from "../chatClient";
import { parseInert } from "../../lib/inertHtml";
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

const QUERY_LIMIT = 500;
const QUERY_DETAIL_LIMIT = 50;

const WORK_ITEM_TOOLS: ToolDefinition[] = [
  defineTool(
    "get_work_item",
    "Read a work item with all its fields, test steps, links, child items, and recent comments.",
    {
      id: { type: "integer", description: "Work item ID" },
    },
    ["id"],
  ),
  defineTool("search_work_items", "Find work items in this project by title text, type, state, or assignment.", {
    text: { type: "string", description: "Words in the title, or a work item ID" },
    type: { type: "string", description: "Work item type, for example Bug, Task, User Story" },
    state: { type: "string", description: "Exact state name" },
    assignedToMe: { type: "boolean", description: "Only items assigned to the current user" },
    activeOnly: { type: "boolean", description: "Exclude closed, done, resolved and removed items" },
    top: { type: "integer", description: "Maximum results, up to 25" },
  }),
  defineTool(
    "run_query",
    "Run a WIQL work item query, or a saved query by name, path, or ID, and return the matching items with the selected columns. Use it for any list, count, or report that needs filters beyond search_work_items.",
    {
      wiql: {
        type: "string",
        description:
          "WIQL text, for example SELECT [System.Id], [System.Title], [System.State] FROM WorkItems WHERE [System.TeamProject] = @project AND ...",
      },
      savedQuery: {
        type: "string",
        description: "Name, path (for example Shared Queries/Open Bugs), or ID of a saved query to run instead of wiql",
      },
      team: { type: "string", description: "Team for team macros such as @CurrentIteration and @TeamAreas. Defaults to the current team." },
    },
  ),
  defineTool(
    "save_query",
    "Save a WIQL query in Azure DevOps so people can open it later. The user must approve it.",
    {
      name: { type: "string", description: "Query name" },
      wiql: { type: "string", description: "WIQL text that has already run successfully with run_query" },
      folder: {
        type: "string",
        description:
          "Parent folder: My Queries (default, private), Shared Queries, or a subfolder such as Shared Queries/Dashboards, created when missing. Dashboards, charts, and teammates need Shared Queries; queries in My Queries can't be added to a dashboard.",
      },
    },
    ["name", "wiql"],
  ),
  defineTool("list_work_item_types", "List the work item types in this project's process, with each type's states and state categories."),
  defineTool(
    "get_work_item_type_fields",
    "Get the fields of a work item type, including custom fields: reference names, display names, data types, descriptions, help text, required flags, and allowed values. Call before creating or updating items of that type.",
    {
      type: { type: "string", description: "Work item type, for example Test Case" },
    },
    ["type"],
  ),
  defineTool(
    "add_work_item_comment",
    "Post a Markdown comment to a work item's discussion. The user must approve it.",
    {
      id: { type: "integer", description: "Work item ID" },
      text: { type: "string", description: "Comment in Markdown" },
    },
    ["id", "text"],
  ),
  defineTool(
    "create_work_items",
    "Create one or more work items in a single approval, including hierarchies (for example Feature > Stories > Tasks) and test cases. Items are created in order. Projects can have custom required fields and rules: call get_work_item_type_fields first and fill every required field. When the project's rules refuse a save, the result names each field and its allowed values; ask the user for those values (use one yourself only when the request already says which), then create the items that were not created. Tell the user about any filledByRules fields.",
    {
      items: {
        type: "array",
        items: {
          type: "object",
          properties: {
            ref: { type: "string", description: "Local name so later items can use it as parentRef" },
            type: { type: "string", description: "Work item type" },
            title: { type: "string" },
            fields: {
              type: "object",
              description:
                'Field reference name to value, for example {"System.Description": "...", "Microsoft.VSTS.Common.Priority": 2}. Text for HTML fields may be Markdown.',
              additionalProperties: true,
            },
            parentId: { type: "integer", description: "Existing parent work item ID" },
            parentRef: { type: "string", description: "ref of an earlier item in this list to use as parent" },
            testsId: { type: "integer", description: "For test cases: ID of the work item this test case tests" },
            relatedIds: {
              type: "array",
              items: { type: "integer" },
              description: "Existing work items to link as Related, for example the story and test case a bug was found in",
            },
            steps: {
              type: "array",
              description:
                "For test cases: ordered steps. A step with sharedStepsId inserts that existing Shared Steps work item instead of its own action.",
              items: {
                type: "object",
                properties: { action: { type: "string" }, expected: { type: "string" }, sharedStepsId: { type: "integer" } },
              },
            },
            parameters: {
              type: "object",
              description:
                "For test cases written from a Scenario Outline: parameter names (the steps write each as @name) and one row of values per run",
              properties: {
                names: { type: "array", items: { type: "string" } },
                rows: { type: "array", items: { type: "array", items: { type: "string" } } },
              },
            },
          },
          required: ["type", "title"],
        },
      },
    },
    ["items"],
  ),
  defineTool(
    "update_work_item",
    "Update fields on a work item. The user must approve it. When the project's rules refuse a change, such as a state that needs another field, the result names each field and its allowed values; ask the user for them (use one yourself only when the request already says which), then try again. Tell the user about any filledByRules fields.",
    {
      id: { type: "integer" },
      fields: {
        type: "object",
        description: 'Field reference name to new value, for example {"System.State": "Active"}',
        additionalProperties: true,
      },
    },
    ["id", "fields"],
  ),
  defineTool(
    "update_work_items",
    "Set the same field values on many work items in one approval, for example moving unfinished items to the next sprint, reassigning, retagging, or changing state. Up to 200 items. The user must approve it. When the project's rules refuse a change, such as a state that needs another field, the result names each field and its allowed values; ask the user for them (use one yourself only when the request already says which), then try again. Tell the user about any filledByRules fields.",
    {
      ids: { type: "array", items: { type: "integer" }, description: "Work item IDs" },
      fields: {
        type: "object",
        description:
          'Field reference name to new value, applied to every item, for example {"System.IterationPath": "Project\\\\Sprint 13"}',
        additionalProperties: true,
      },
      summary: {
        type: "string",
        description: "One line shown to the user, for example: Move 14 unfinished items from Sprint 12 to Sprint 13",
      },
    },
    ["ids", "fields", "summary"],
  ),
];

export const workItemTools: ToolModule = {
  tools: WORK_ITEM_TOOLS,
  writeTools: {
    create_work_items: "workItemsCreated",
    update_work_item: "workItemsUpdated",
    update_work_items: "workItemsUpdated",
    add_work_item_comment: "comments",
    save_query: "planning",
  },
  label: workItemToolLabel,
  run: runWorkItemTool,
};

function workItemToolLabel(name: string, args: ToolArgs): string | undefined {
  const str = (key: string) => String(args[key] ?? "").trim();
  switch (name) {
    case "get_work_item":
      return t("toolReadItem", { id: str("id") });
    case "search_work_items":
      return str("text") ? t("toolSearchedItemsFor", { text: str("text") }) : t("toolSearchedItems");
    case "update_work_items":
      return t("toolUpdateMany", { count: Array.isArray(args.ids) ? args.ids.length : 0 });
    case "run_query":
      return str("savedQuery") ? t("toolRanSavedQuery", { name: str("savedQuery") }) : t("toolRanQuery");
    case "save_query":
      return t("toolSaveQuery", { name: str("name") });
    case "add_work_item_comment":
      return t("toolComment", { id: str("id") });
    case "list_work_item_types":
      return t("toolListedTypes");
    case "get_work_item_type_fields":
      return t("toolReadFields", { type: str("type") });
    case "create_work_items": {
      const items = Array.isArray(args.items) ? (args.items as ToolArgs[]) : [];
      return items.length === 1
        ? t("toolCreateOne", { type: String(items[0].type || ""), title: String(items[0].title || "") })
        : t("toolCreateMany", { count: items.length });
    }
    case "update_work_item":
      return t("toolUpdate", { id: str("id") });
    default:
      return undefined;
  }
}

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

export function parseTestSteps(value: unknown): { step: number; action: string; expected: string }[] | undefined {
  if (typeof value !== "string" || !value.trim()) return undefined;
  const doc = parseInert(value, "text/xml");
  return Array.from(doc.getElementsByTagName("step")).map((step, index) => {
    const parts = step.getElementsByTagName("parameterizedString");
    return {
      step: index + 1,
      action: htmlToText(parts[0]?.textContent || "", 800),
      expected: htmlToText(parts[1]?.textContent || "", 800),
    };
  });
}

interface PlannedItem {
  ref?: string;
  type: string;
  title: string;
  fields: Record<string, unknown>;
  parentId?: number;
  parentRef?: string;
  testsId?: number;
  relatedIds?: number[];
  steps?: TestStep[];
  parameters?: TestParameters;
}

export function readNewItems(args: ToolArgs): PlannedItem[] {
  const raw = Array.isArray(args.items) ? (args.items as ToolArgs[]) : [];
  if (!raw.length) throw new Error("'items' must contain at least one work item.");
  if (raw.length > 50) throw new Error("Create at most 50 work items at a time.");
  return raw.map((item) => ({
    ref: optionalString(item.ref),
    type: requireString(item.type, "type"),
    title: requireString(item.title, "title"),
    fields:
      item.fields && typeof item.fields === "object" && !Array.isArray(item.fields) ? { ...(item.fields as Record<string, unknown>) } : {},
    parentId: item.parentId === undefined || item.parentId === null ? undefined : requireId(item.parentId),
    parentRef: optionalString(item.parentRef),
    testsId: item.testsId === undefined || item.testsId === null ? undefined : requireId(item.testsId),
    relatedIds: Array.isArray(item.relatedIds) ? [...new Set(item.relatedIds.map(requireId))].slice(0, 10) : undefined,
    steps: Array.isArray(item.steps)
      ? (item.steps as ToolArgs[])
          .filter((step) => sharedStepsOf(step) || optionalString(step.action))
          .map((step) => {
            const sharedStepsId = sharedStepsOf(step);
            return sharedStepsId
              ? { action: "", sharedStepsId }
              : { action: String(step.action).trim(), expected: optionalString(step.expected) };
          })
      : undefined,
    parameters: cleanTestParameters(item.parameters),
  }));
}

const sharedStepsOf = (step: ToolArgs) =>
  typeof step.sharedStepsId === "number" && Number.isInteger(step.sharedStepsId) && step.sharedStepsId > 0 ? step.sharedStepsId : undefined;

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
