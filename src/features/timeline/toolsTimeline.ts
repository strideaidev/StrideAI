import {
  getFieldDefinitions,
  getIterationDates,
  getWorkItemsMany,
  personName,
  queryByWiql,
  queryIds,
  updateWorkItem,
  WorkItem,
} from "../../platform/ado";
import { AgentContext, optionalString, requireId, ToolArgs, ToolModule } from "../../assistant/toolkit";
import { defineTool, ToolDefinition } from "../../assistant/chatClient";
import { t } from "../../i18n";
import { localToday } from "../../lib/dates";
import { compareSchedules, groupStatus, schedule, TimelineInput } from "./timeline";
import { stateCategories } from "../../assistant/toolkit";

const MAX_ITEMS = 300;
const MAX_ROWS = 150;
export const GROUP_BY = ["hierarchy", "project", "area", "iteration", "assignee", "type", "tag"] as const;
type GroupBy = (typeof GROUP_BY)[number];

const TIMELINE_TOOLS: ToolDefinition[] = [
  defineTool(
    "get_timeline",
    "Timeline (Gantt chart) or roadmap of work items: planned dates, progress, predecessor links, the critical path, what is overdue, and what will finish after its target date. Dates come from the mapped start and target fields, then the iteration, then children, predecessors, or remaining work. Use it for Gantt charts, roadmaps, 'where are we on delivery', status per project, and what-if questions such as 'what if #123 slips two weeks'. Give rootId for an epic or feature with everything below it, or a flat WIQL query or ids.",
    {
      rootId: { type: "integer", description: "An epic, feature, or other parent; everything below it is included." },
      wiql: { type: "string", description: "A flat WIQL query: SELECT [System.Id] FROM WorkItems WHERE ..." },
      ids: { type: "array", items: { type: "integer" } },
      includeChildren: { type: "boolean", description: "Also include everything below the selected items. Default true." },
      groupBy: {
        type: "string",
        enum: [...GROUP_BY],
        description:
          "Rows grouped by parent (hierarchy, the default) or by a field. 'project' uses the mapped Project field and gives a status per project.",
      },
      includeDone: { type: "boolean", description: "Include finished items. Default true." },
      whatIf: {
        type: "array",
        description: "Move the planned dates of some items by whole days to see what else moves. Nothing is saved.",
        items: {
          type: "object",
          properties: { id: { type: "integer" }, days: { type: "integer", description: "Positive delays, negative pulls in." } },
          required: ["id", "days"],
          additionalProperties: false,
        },
      },
      title: { type: "string", description: "Short chart title." },
    },
  ),
  defineTool(
    "reschedule_work_items",
    "Change the start and target dates of work items, for example after the user moved bars on a timeline or accepted a what-if. Uses the mapped start and target date fields. Up to 50 items. The user must approve it.",
    {
      items: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "integer" },
            start: { type: "string", description: "YYYY-MM-DD" },
            target: { type: "string", description: "YYYY-MM-DD" },
          },
          required: ["id"],
          additionalProperties: false,
        },
      },
      summary: { type: "string", description: "One line shown to the user." },
    },
    ["items"],
  ),
];

export const timelineTools: ToolModule = {
  tools: TIMELINE_TOOLS,
  writeTools: { reschedule_work_items: "workItemsUpdated" },
  label: timelineToolLabel,
  run: runTimelineTool,
};

function timelineToolLabel(name: string, args: ToolArgs): string | undefined {
  switch (name) {
    case "get_timeline":
      return t("toolTimeline");
    case "reschedule_work_items":
      return t("toolReschedule", { count: Array.isArray(args.items) ? args.items.length : 0 });
    default:
      return undefined;
  }
}

async function runTimelineTool(ctx: AgentContext, name: string, args: ToolArgs): Promise<unknown> {
  switch (name) {
    case "get_timeline":
      return timeline(ctx, args);
    case "reschedule_work_items":
      return reschedule(ctx, args);
    default:
      return undefined;
  }
}

const dateOf = (value: unknown) => (typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : undefined);
const numberOf = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : undefined);
const lastSegment = (value: unknown) =>
  String(value || "")
    .split("\\")
    .pop() || "";

/** The date fields this project uses: the mapped field when it exists, otherwise the standard one. */
async function dateFields(ctx: AgentContext) {
  const definitions = await getFieldDefinitions(ctx.project).catch(() => new Map());
  const pick = (...names: (string | undefined)[]) => names.find((name) => name && definitions.has(name.toLowerCase()));
  return {
    definitions,
    start: pick(ctx.fields?.start, "Microsoft.VSTS.Scheduling.StartDate"),
    target: pick(ctx.fields?.target, "Microsoft.VSTS.Scheduling.TargetDate", "Microsoft.VSTS.Scheduling.FinishDate"),
    project: pick(ctx.fields?.project),
    has: (name: string) => definitions.has(name.toLowerCase()),
  };
}

function groupKey(item: WorkItem, groupBy: GroupBy, projectField: string | undefined): string | undefined {
  const value = (name: string) => item.fields[name];
  switch (groupBy) {
    case "project":
      return projectField ? String(value(projectField) ?? "").trim() : "";
    case "area":
      return lastSegment(value("System.AreaPath"));
    case "iteration":
      return lastSegment(value("System.IterationPath"));
    case "assignee":
      return personName(value("System.AssignedTo")) || "";
    case "type":
      return String(value("System.WorkItemType") || "");
    case "tag":
      return String(value("System.Tags") || "")
        .split(";")[0]
        .trim();
    default:
      return undefined;
  }
}

async function timeline(ctx: AgentContext, args: ToolArgs) {
  const { project } = ctx;
  const fields = await dateFields(ctx);
  const groupBy: GroupBy = GROUP_BY.includes(args.groupBy as GroupBy) ? (args.groupBy as GroupBy) : "hierarchy";
  if (groupBy === "project" && !fields.project) {
    throw new Error(
      "No Project field is mapped. Ask a Project Administrator to set it in Settings > Field mapping, or group by area, iteration, or tag instead.",
    );
  }

  const rootId = args.rootId === undefined || args.rootId === null || args.rootId === "" ? undefined : requireId(args.rootId);
  const listed = (Array.isArray(args.ids) ? args.ids : []).map(requireId).slice(0, 200);
  const wiql = optionalString(args.wiql);
  let selected: number[];
  if (rootId) selected = [rootId];
  else if (listed.length) selected = listed;
  else if (wiql) selected = await queryIds(project, wiql, MAX_ITEMS);
  else throw new Error("Give rootId, ids, or a WIQL query.");
  if (!selected.length)
    return { title: optionalString(args.title), rows: [], counts: { items: 0 }, note: "The query returned no work items." };

  const parentOf = new Map<number, number>();
  let all = [...selected];
  if (rootId || args.includeChildren !== false) {
    const tree = await queryByWiql(
      project,
      [
        "SELECT [System.Id] FROM WorkItemLinks WHERE",
        `[Source].[System.Id] IN (${selected.slice(0, 200).join(",")})`,
        "AND [System.Links.LinkType] = 'System.LinkTypes.Hierarchy-Forward'",
        "MODE (Recursive)",
      ].join(" "),
      undefined,
      5000,
    );
    for (const relation of tree.workItemRelations || []) {
      if (!relation.target) continue;
      all.push(relation.target.id);
      if (relation.source && relation.rel) parentOf.set(relation.target.id, relation.source.id);
    }
  }
  all = [...new Set(all)];
  const truncatedItems = all.length > MAX_ITEMS ? all.length : undefined;
  all = all.slice(0, MAX_ITEMS);

  const wanted = [
    "System.Id",
    "System.Title",
    "System.WorkItemType",
    "System.State",
    "System.AssignedTo",
    "System.AreaPath",
    "System.IterationPath",
    "System.Tags",
    "System.Parent",
    "Microsoft.VSTS.Common.ClosedDate",
    "Microsoft.VSTS.Scheduling.RemainingWork",
    "Microsoft.VSTS.Scheduling.CompletedWork",
    fields.start,
    fields.target,
    fields.project,
  ].filter((name): name is string => !!name && (name === "System.Id" || fields.has(name)));
  const idList = all.join(",");
  const [items, iterationDates, states, links] = await Promise.all([
    getWorkItemsMany(project, all, [...new Set(wanted)]),
    getIterationDates(project).catch(() => new Map<string, { start?: string; finish?: string }>()),
    stateCategories(project),
    queryByWiql(
      project,
      [
        "SELECT [System.Id] FROM WorkItemLinks WHERE",
        `([Source].[System.Id] IN (${idList}) OR [Target].[System.Id] IN (${idList}))`,
        "AND [System.Links.LinkType] = 'System.LinkTypes.Dependency-Forward'",
        "MODE (MustContain)",
      ].join(" "),
      undefined,
      2000,
    ).catch(() => ({ workItemRelations: [] })),
  ]);
  const predecessors = new Map<number, number[]>();
  for (const relation of links.workItemRelations || []) {
    if (!relation.source || !relation.target || !relation.rel) continue;
    predecessors.set(relation.target.id, [...(predecessors.get(relation.target.id) || []), relation.source.id]);
  }

  const category = (item: WorkItem) => states.category(item.fields["System.WorkItemType"], item.fields["System.State"]);
  const includeDone = args.includeDone !== false;
  const kept = items.filter((item) => category(item) !== "Removed" && (includeDone || category(item) !== "Completed"));
  const inputs: TimelineInput[] = kept.map((item) => {
    const iteration = iterationDates.get(String(item.fields["System.IterationPath"] || "").toLowerCase());
    const parent = numberOf(item.fields["System.Parent"]) ?? parentOf.get(item.id);
    return {
      id: item.id,
      title: String(item.fields["System.Title"] || "").slice(0, 120),
      type: String(item.fields["System.WorkItemType"] || ""),
      state: String(item.fields["System.State"] || ""),
      done: category(item) === "Completed",
      parentId: parent,
      predecessors: predecessors.get(item.id) || [],
      start: fields.start ? dateOf(item.fields[fields.start]) : undefined,
      target: fields.target ? dateOf(item.fields[fields.target]) : undefined,
      closed: dateOf(item.fields["Microsoft.VSTS.Common.ClosedDate"]),
      iterationStart: dateOf(iteration?.start),
      iterationFinish: dateOf(iteration?.finish),
      remainingHours: numberOf(item.fields["Microsoft.VSTS.Scheduling.RemainingWork"]),
      completedHours: numberOf(item.fields["Microsoft.VSTS.Scheduling.CompletedWork"]),
      assignedTo: personName(item.fields["System.AssignedTo"]) || undefined,
      group: groupKey(item, groupBy, fields.project),
    };
  });

  const today = localToday();
  const known = new Set(inputs.map((input) => input.id));
  const shifts = (Array.isArray(args.whatIf) ? args.whatIf : [])
    .map((shift) => ({ id: requireId((shift as ToolArgs).id), days: Math.round(Number((shift as ToolArgs).days) || 0) }))
    .filter((shift) => shift.days && known.has(shift.id))
    .slice(0, 20);
  const base = schedule(inputs, today);
  const scenario = shifts.length ? schedule(inputs, today, shifts) : undefined;
  const result = scenario || base;
  const before = new Map(base.rows.map((row) => [row.id, row]));
  const rows = result.rows.slice(0, MAX_ROWS).map((row) => {
    const was = scenario ? before.get(row.id) : undefined;
    const moved = was && (was.start !== row.start || was.end !== row.end || was.forecastEnd !== row.forecastEnd);
    return {
      ...row,
      progress: row.progress === undefined ? undefined : Math.round(row.progress * 100) / 100,
      predecessors: row.predecessors.length ? row.predecessors : undefined,
      wasStart: moved ? was?.start : undefined,
      wasEnd: moved ? was?.forecastEnd : undefined,
    };
  });
  const titles = new Map(inputs.map((input) => [input.id, input.title]));
  return {
    title: optionalString(args.title),
    groupBy,
    today,
    fields: { start: fields.start, target: fields.target, project: groupBy === "project" ? fields.project : undefined },
    start: result.start,
    end: result.end,
    counts: {
      items: result.rows.length,
      done: result.rows.filter((row) => row.done).length,
      overdue: result.rows.filter((row) => row.overdue).length,
      beyondTarget: result.rows.filter((row) => row.beyondTarget).length,
      unscheduled: result.rows.filter((row) => !row.start && !row.end).length,
    },
    groups: groupBy === "hierarchy" ? undefined : groupStatus(result.rows, today),
    critical: result.critical.slice(0, 40),
    whatIf: scenario
      ? {
          shifts: shifts.map((shift) => ({ ...shift, title: titles.get(shift.id) })),
          moved: compareSchedules(base, scenario).slice(0, 60),
          endBefore: base.end,
          endAfter: scenario.end,
        }
      : undefined,
    rows,
    truncated: result.rows.length > MAX_ROWS || truncatedItems ? Math.max(result.rows.length, truncatedItems || 0) : undefined,
  };
}

async function reschedule(ctx: AgentContext, args: ToolArgs) {
  const fields = await dateFields(ctx);
  if (!fields.start && !fields.target)
    throw new Error("This project has no start or target date fields. Map them in Settings > Field mapping.");
  const changes = (Array.isArray(args.items) ? args.items : [])
    .slice(0, 50)
    .map((entry) => {
      const item = entry as ToolArgs;
      const start = optionalString(item.start);
      const target = optionalString(item.target);
      for (const value of [start, target]) {
        if (value && !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error(`'${value}' is not a date in YYYY-MM-DD format.`);
      }
      if (start && target && target < start)
        throw new Error(`#${String(item.id)}: the target date ${target} is before the start date ${start}.`);
      return { id: requireId(item.id), start, target };
    })
    .filter((change) => change.start || change.target);
  if (!changes.length) throw new Error("No dates to change were given.");
  const updated: { id: number; start?: string; target?: string }[] = [];
  const failed: { id: number; error: string }[] = [];
  for (const change of changes) {
    const values: Record<string, unknown> = {};
    if (change.start && fields.start) values[fields.start] = `${change.start}T00:00:00Z`;
    if (change.target && fields.target) values[fields.target] = `${change.target}T00:00:00Z`;
    if (!Object.keys(values).length) continue;
    try {
      await updateWorkItem(ctx.project, change.id, values);
      updated.push(change);
    } catch (error) {
      failed.push({ id: change.id, error: error instanceof Error ? error.message : String(error) });
    }
  }
  return {
    ok: !failed.length,
    updatedCount: updated.length,
    updated,
    failed: failed.length ? failed : undefined,
    fields: { start: fields.start, target: fields.target },
  };
}
