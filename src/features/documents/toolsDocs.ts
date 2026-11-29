import { AdoTeam, getFieldDefinitions, getWorkItemsMany, personName, queryByWiql, WorkItem } from "../../platform/ado";
import { saveVersion } from "./documentStore";
import { AgentContext, findTeam, optionalString, requireId, ToolArgs, ToolContext, ToolModule } from "../../assistant/toolkit";
import { CHART_TOOLS } from "../boards/boards";
import { defineTool, ToolDefinition } from "../../assistant/chatClient";
import { DocSection, DocTable, DocumentData } from "./documents";
import { t } from "../../i18n";
import { stateCategories } from "../../assistant/toolkit";

export const DOC_TEMPLATES = [
  "status",
  "sprintReview",
  "retrospective",
  "releaseNotes",
  "requirements",
  "traceability",
  "testReport",
  "custom",
] as const;
const SOURCES = ["sprint", "query", "chart", "tests", "release"] as const;
const MAX_SECTIONS = 20;
const MAX_ROWS = 100;

const DOC_TOOLS: ToolDefinition[] = [
  defineTool(
    "create_document",
    "Create a report or document that the user previews in the chat and then downloads as Word, PDF, or Excel, or saves to the wiki. You write each section's text; tables, key figures, and charts come from a section's source, which StrideAI reads and calculates, so never type numbers or lists of items yourself. Built-in templates and their usual sections: status (Summary, Progress, Risks and issues, Next steps), sprintReview (Sprint goal, Completed, Not completed, Demo, Next sprint), retrospective (What went well, What to improve, Actions), releaseNotes (Highlights, New features, Fixes, Known issues), requirements (Overview, Requirements, Acceptance criteria), traceability (Requirements and their tests), testReport (Summary, Results, Failures, Next steps), and custom.",
    {
      title: { type: "string" },
      subtitle: { type: "string", description: "For example the team, sprint, or period." },
      template: { type: "string", enum: [...DOC_TEMPLATES] },
      wordTemplate: {
        type: "string",
        description:
          "Name of a Word template the administrators uploaded, when the user asks for it. The user can also pick one before downloading.",
      },
      sections: {
        type: "array",
        description: `Up to ${MAX_SECTIONS} sections in order.`,
        items: {
          type: "object",
          properties: {
            heading: { type: "string" },
            text: { type: "string", description: "Your text: paragraphs, '- ' bullets, and **bold**. No tables." },
            source: {
              type: "object",
              description:
                "Data for this section. sprint: key figures and people (show summary), or the sprint's completed or open items. query: a WIQL query as a table (a links query lists each link). chart: a timeline, burnup, cumulative flow, metric tiles, or flow metrics chart with the same arguments as that tool. tests: a test suite's results. release: the work items and pull requests of a release.",
              properties: {
                kind: { type: "string", enum: [...SOURCES] },
                team: { type: "string" },
                sprint: { type: "string", description: "current (default), previous, or a sprint name." },
                show: { type: "string", enum: ["summary", "completed", "open", "workItems", "pullRequests"] },
                wiql: { type: "string" },
                columns: { type: "array", items: { type: "string" }, description: "Extra field reference names for a query table." },
                tool: { type: "string", enum: CHART_TOOLS },
                args: { type: "object", description: "The chart tool's arguments." },
                planId: { type: "integer" },
                suiteId: { type: "integer" },
                fromRun: { type: "integer" },
                toRun: { type: "integer" },
                since: { type: "string" },
                until: { type: "string" },
                repository: { type: "string" },
                targetBranch: { type: "string" },
              },
              required: ["kind"],
            },
          },
        },
      },
    },
    ["title", "sections"],
  ),
];

export const docTools: ToolModule = { tools: DOC_TOOLS, label: docToolLabel, run: runDocTool };

function docToolLabel(name: string): string | undefined {
  return name === "create_document" ? t("toolDocument") : undefined;
}

async function runDocTool(ctx: ToolContext, name: string, args: ToolArgs): Promise<unknown> {
  if (name !== "create_document") return undefined;
  const document = await createDocument(ctx, args);
  // The library is a convenience; a storage problem must not take the document away.
  const saved = await saveVersion(ctx.project.id, document).catch(() => undefined);
  return saved
    ? {
        ...document,
        version: saved.version,
        earlier: saved.earlier,
        ...(saved.earlier
          ? {
              next: `This is version ${saved.version}; the card can compare it with the ${saved.earlier} earlier version(s). Mention that when the user asked for an update of a recurring report.`,
            }
          : {}),
      }
    : document;
}

const str = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");
const today = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
};

function limited(table: DocTable): DocTable {
  return table.rows.length > MAX_ROWS ? { ...table, rows: table.rows.slice(0, MAX_ROWS), total: table.rows.length } : table;
}

async function createDocument(ctx: ToolContext, args: ToolArgs): Promise<DocumentData & { wordTemplate?: string }> {
  const title = str(args.title, 150);
  if (!title) throw new Error("Give the document a title.");
  const raw = (Array.isArray(args.sections) ? args.sections : []) as ToolArgs[];
  if (!raw.length) throw new Error("Give the document at least one section.");
  if (raw.length > MAX_SECTIONS) throw new Error(`A document can have up to ${MAX_SECTIONS} sections.`);
  const sections: DocSection[] = [];
  for (const item of raw) {
    const section: DocSection = { heading: str(item.heading, 150) || undefined, text: str(item.text, 6000) || undefined };
    const source = item.source && typeof item.source === "object" ? (item.source as ToolArgs) : undefined;
    if (source) {
      try {
        Object.assign(section, await readSource(ctx, source));
      } catch (error) {
        section.error = error instanceof Error ? error.message : String(error);
      }
    }
    sections.push(section);
  }
  const template = (DOC_TEMPLATES as readonly string[]).includes(String(args.template)) ? String(args.template) : "custom";
  return {
    title,
    subtitle: str(args.subtitle, 200) || undefined,
    template,
    wordTemplate: str(args.wordTemplate, 80) || undefined,
    project: ctx.project.name,
    author: ctx.userName,
    date: today(),
    sections,
  };
}

async function readSource(ctx: ToolContext, source: ToolArgs): Promise<Partial<DocSection>> {
  switch (source.kind) {
    case "sprint":
      return sprintSource(ctx, source);
    case "query":
      return {
        table: await queryTable(
          ctx,
          requireText(source.wiql, "wiql"),
          source.columns,
          optionalString(source.team) ? await findTeam(ctx.project, source.team) : undefined,
        ),
      };
    case "chart":
      return chartSource(ctx, source);
    case "tests":
      return testsSource(ctx, source);
    case "release":
      return releaseSource(ctx, source);
    default:
      throw new Error(`'${String(source.kind)}' is not a data source. Use sprint, query, chart, tests, or release.`);
  }
}

function requireText(value: unknown, name: string): string {
  const text = optionalString(value);
  if (!text) throw new Error(`The source needs ${name}.`);
  return text;
}

/** Runs another tool for a section's data and returns its result, or throws the tool's error. */
async function json(ctx: ToolContext, tool: string, args: Record<string, unknown>): Promise<Record<string, unknown>> {
  const result = JSON.parse(await ctx.runTool(tool, args)) as Record<string, unknown>;
  if (typeof result.error === "string") throw new Error(result.error);
  return result;
}

const number = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : undefined);

async function sprintSource(ctx: ToolContext, source: ToolArgs): Promise<Partial<DocSection>> {
  const report = await json(ctx, "get_sprint_report", {
    team: optionalString(source.team),
    sprint: optionalString(source.sprint) || "current",
  });
  const sprint = (report.sprint || {}) as { name?: string; path?: string; workingDays?: number; remainingWorkingDays?: number };
  const totals = (report.totals || {}) as { completed?: number };
  if (source.show === "completed" || source.show === "open") {
    if (!sprint.path) throw new Error("The sprint has no path.");
    const states = await stateCategories(ctx.project);
    const escaped = sprint.path.replace(/'/g, "''");
    const wiql = `SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project AND [System.IterationPath] = '${escaped}' AND [System.WorkItemType] IN (${states.requirementTypes.map((type) => `'${type.replace(/'/g, "''")}'`).join(", ")}) ORDER BY [System.State]`;
    const done = (item: WorkItem) => states.category(item.fields["System.WorkItemType"], item.fields["System.State"]) === "Completed";
    const removed = (item: WorkItem) => states.category(item.fields["System.WorkItemType"], item.fields["System.State"]) === "Removed";
    const table = await queryTable(
      ctx,
      wiql,
      undefined,
      undefined,
      (item) => !removed(item) && (source.show === "completed" ? done(item) : !done(item)),
    );
    return { table: { ...table, title: undefined } };
  }
  const points = report.points as { field: string; total: number; done: number } | undefined;
  const work = report.remainingWork as { hours: number; capacityHours?: number } | undefined;
  const attention = (report.attention || {}) as Record<string, { count?: number }>;
  const kpis = [
    { label: t("docKpiSprint"), value: String(sprint.name || "") },
    { label: t("docKpiDone"), value: `${number(report.completedPercent) ?? 0}% (${totals.completed || 0} / ${number(report.count) ?? 0})` },
    ...(points ? [{ label: points.field, value: `${points.done} / ${points.total}` }] : []),
    ...(work
      ? [{ label: t("cardRemainingWork"), value: `${work.hours} h${work.capacityHours !== undefined ? ` / ${work.capacityHours} h` : ""}` }]
      : []),
    { label: t("cardDaysLeft"), value: `${sprint.remainingWorkingDays ?? "–"} / ${sprint.workingDays ?? "–"}` },
    ...(["blocked", "stale", "unassigned", "noEstimate"] as const)
      .filter((key) => attention[key]?.count)
      .map((key) => ({
        label: t(
          key === "blocked" ? "cardBlocked" : key === "stale" ? "cardStale" : key === "unassigned" ? "cardUnassigned" : "cardNoEstimate",
          { date: "" },
        ),
        value: String(attention[key].count),
      })),
  ];
  const people = (Array.isArray(report.people) ? report.people : []) as {
    name: string;
    done: number;
    inProgress: number;
    notStarted: number;
    remainingWork: number;
    capacityHours?: number;
  }[];
  return {
    kpis,
    table: people.length
      ? {
          columns: [
            t("usagePerson"),
            t("cardStateDone"),
            t("cardStateActive"),
            t("cardStateNew"),
            t("cardRemainingWork"),
            t("docCapacity"),
          ],
          rows: people.map((person) => [
            person.name,
            person.done,
            person.inProgress,
            person.notStarted,
            person.remainingWork,
            person.capacityHours ?? "",
          ]),
        }
      : undefined,
  };
}

const BASE_FIELDS = ["System.Id", "System.WorkItemType", "System.Title", "System.State", "System.AssignedTo"];

/** A WIQL query as a table; a links query lists each link with both items. */
export async function queryTable(
  ctx: AgentContext,
  wiql: string,
  extra: unknown,
  team?: AdoTeam,
  keep?: (item: WorkItem) => boolean,
): Promise<DocTable> {
  const definitions = await getFieldDefinitions(ctx.project).catch(() => new Map());
  const extraFields = (Array.isArray(extra) ? extra : [])
    .map(String)
    .map(
      (name) =>
        definitions.get(name.toLowerCase())?.referenceName ||
        [...definitions.values()].find((field) => field.name.toLowerCase() === name.toLowerCase())?.referenceName,
    )
    .filter((name): name is string => !!name && !BASE_FIELDS.includes(name))
    .slice(0, 6);
  const label = (field: string) => definitions.get(field.toLowerCase())?.name || field.split(".").pop() || field;
  const result = await queryByWiql(ctx.project, wiql, team, 1000);
  const show = (value: unknown) =>
    value === undefined || value === null
      ? ""
      : typeof value === "object"
        ? personName(value)
        : typeof value === "number"
          ? value
          : String(value).slice(0, 300);
  if (result.workItemRelations?.length && !result.workItems?.length) {
    const links = result.workItemRelations.filter((relation) => relation.source && relation.target).slice(0, 300);
    const ids = [...new Set(links.flatMap((relation) => [relation.source!.id, relation.target!.id]))];
    const items = new Map((await getWorkItemsMany(ctx.project, ids, BASE_FIELDS)).map((item) => [item.id, item]));
    return limited({
      columns: ["ID", t("docTitle"), t("docLinked"), t("docLinkedTitle"), t("docType"), t("docState")],
      rows: links.map((relation) => {
        const source = items.get(relation.source!.id);
        const target = items.get(relation.target!.id);
        return [
          relation.source!.id,
          show(source?.fields["System.Title"]),
          relation.target!.id,
          show(target?.fields["System.Title"]),
          show(target?.fields["System.WorkItemType"]),
          show(target?.fields["System.State"]),
        ];
      }),
    });
  }
  const ids = (result.workItems || []).map((item) => item.id);
  const loaded = await getWorkItemsMany(ctx.project, ids.slice(0, 400), [...BASE_FIELDS, ...extraFields]);
  const byId = new Map(loaded.map((item) => [item.id, item]));
  const items = ids.map((id) => byId.get(id)).filter((item): item is WorkItem => !!item && (!keep || keep(item)));
  return limited({
    columns: ["ID", t("docType"), t("docTitle"), t("docState"), t("docAssignedTo"), ...extraFields.map(label)],
    rows: items.map((item) => [
      item.id,
      show(item.fields["System.WorkItemType"]),
      show(item.fields["System.Title"]),
      show(item.fields["System.State"]),
      show(item.fields["System.AssignedTo"]) || t("cardUnassigned", { date: "" }),
      ...extraFields.map((field) => show(item.fields[field])),
    ]),
    total: ids.length > items.length && !keep ? ids.length : undefined,
  });
}

async function chartSource(ctx: ToolContext, source: ToolArgs): Promise<Partial<DocSection>> {
  const tool = String(source.tool || "");
  if (!CHART_TOOLS.includes(tool)) throw new Error(`A chart can be one of: ${CHART_TOOLS.join(", ")}.`);
  const args =
    source.args && typeof source.args === "object" && !Array.isArray(source.args) ? (source.args as Record<string, unknown>) : {};
  const data = await json(ctx, tool, args);
  return { chart: { tool, args, title: typeof data.title === "string" ? data.title : undefined, data } };
}

async function testsSource(ctx: ToolContext, source: ToolArgs): Promise<Partial<DocSection>> {
  const result = await json(ctx, "get_test_points", { planId: requireId(source.planId), suiteId: requireId(source.suiteId) });
  const totals = (result.totals || {}) as Record<string, number>;
  const points = (Array.isArray(result.points) ? result.points : []) as Record<string, unknown>[];
  return {
    kpis: [
      { label: t("docTestsTotal"), value: String(result.total ?? 0) },
      ...Object.entries(totals)
        .sort((a, b) => b[1] - a[1])
        .map(([outcome, count]) => ({ label: outcome, value: String(count) })),
      ...(result.passRate ? [{ label: t("docPassRate"), value: String(result.passRate) }] : []),
    ],
    table: limited({
      columns: ["ID", t("docTitle"), t("docConfiguration"), t("docTester"), t("docOutcome"), t("docLastRun")],
      rows: points.map((point) => [
        Number(point.testCaseId) || "",
        String(point.title || ""),
        String(point.configuration || ""),
        String(point.tester || ""),
        String(point.outcome || ""),
        String(point.lastRun || ""),
      ]),
      total: Number(result.total) > points.length ? Number(result.total) : undefined,
    }),
  };
}

async function releaseSource(ctx: ToolContext, source: ToolArgs): Promise<Partial<DocSection>> {
  const pick = (key: string) => (source[key] === undefined || source[key] === null || source[key] === "" ? undefined : source[key]);
  const result = await json(ctx, "get_release_changes", {
    fromRun: pick("fromRun"),
    toRun: pick("toRun"),
    since: pick("since"),
    until: pick("until"),
    repository: pick("repository"),
    targetBranch: pick("targetBranch"),
  });
  const workItems = (Array.isArray(result.workItems) ? result.workItems : []) as {
    id: number;
    type?: string;
    title?: string;
    state?: string;
  }[];
  const pullRequests = (Array.isArray(result.pullRequests) ? result.pullRequests : []) as (
    { id: number; title?: string; author?: string; closed?: string } | number
  )[];
  const kpis = [
    { label: t("docWorkItems"), value: String(workItems.length) },
    { label: t("docPullRequests"), value: String(pullRequests.length) },
  ];
  if (source.show === "pullRequests") {
    return {
      kpis,
      table: limited({
        columns: ["ID", t("docTitle"), t("docAuthor"), t("docCompleted")],
        rows: pullRequests.map((pr) =>
          typeof pr === "number" ? [pr, "", "", ""] : [pr.id, pr.title || "", pr.author || "", pr.closed || ""],
        ),
      }),
    };
  }
  return {
    kpis,
    table: limited({
      columns: ["ID", t("docType"), t("docTitle"), t("docState")],
      rows: workItems.map((item) => [item.id, item.type || "", item.title || "", item.state || ""]),
    }),
  };
}
