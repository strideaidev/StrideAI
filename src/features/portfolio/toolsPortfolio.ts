import { PORTFOLIO_TOOL_FEATURES, TOOLS } from "./definitions";
export { PORTFOLIO_TOOL_FEATURES } from "./definitions";
import {
  ids,
  optionalString,
  POINT_FIELDS,
  stateCategories,
  ToolContext,
  ToolModule,
  wiqlList,
  resolvePipeline,
} from "../../assistant/toolkit";
import {
  buildUrl,
  downloadBuildArtifact,
  getChangesBetweenBuilds,
  getWorkItemsMany,
  listBuildArtifacts,
  listBuilds,
  personName,
  queryIds,
  workItemUrl,
} from "../../platform/ado";
import { errorText } from "../../lib/errors";
import { extractStewardJson } from "../quality/stewardArtifact";
import { isRoleReport, reportList, reportRecord } from "../rolePacks/report";
import type { RoleReport } from "../rolePacks/report";
import { runPortfolioAnalysis } from "./analytics";

export const portfolioTools: ToolModule = {
  tools: TOOLS,
  label: (name) => (PORTFOLIO_TOOL_FEATURES[name] ? TOOLS.find((tool) => tool.function.name === name)?.function.description : undefined),
  async run(ctx, name, args) {
    const feature = PORTFOLIO_TOOL_FEATURES[name];
    if (!feature) return undefined;
    if (name === "get_leadership_digest") {
      // Each part stands alone: a part that fails becomes a warning instead of failing the whole digest.
      const parts = [
        { label: "Delivery outlook", run: () => portfolioTools.run(ctx, "get_delivery_outlook", {}) },
        { label: "Ageing", run: () => portfolioTools.run(ctx, "get_ageing_report", {}) },
        ...(optionalString(args.pipeline)
          ? [
              {
                label: "Engineering metrics",
                run: () => portfolioTools.run(ctx, "get_engineering_metrics", { pipeline: args.pipeline, days: 30 }),
              },
            ]
          : []),
      ];
      const settled = await Promise.allSettled(parts.map((part) => part.run()));
      const usable = settled.flatMap((entry) => (entry.status === "fulfilled" && isRoleReport(entry.value) ? [entry.value] : []));
      const missing = settled.flatMap((entry, index) =>
        entry.status === "rejected"
          ? [{ tone: "warning" as const, text: `${parts[index].label} is missing: ${errorText(entry.reason)}` }]
          : [],
      );
      if (!usable.length && missing.length) throw new Error(missing.map((entry) => entry.text).join(" "));
      return {
        kind: "leadership-digest",
        title: "Monthly leadership digest",
        metrics: usable.flatMap((entry) => entry.metrics),
        tables: usable.flatMap((entry) => entry.tables),
        series: usable.flatMap((entry) => entry.series ?? []),
        findings: [...missing, ...usable.flatMap((entry) => entry.findings)],
        basis: usable.flatMap((entry) => entry.basis),
        actions: [
          {
            label: "Draft leadership document",
            prompt:
              "Create a monthly leadership digest document from these observed portfolio facts. Cite sources, retain unknown measures and forecast assumptions, and do not infer productivity from individual activity.",
          },
        ],
      } satisfies RoleReport;
    }
    let operation: string;
    let input: Record<string, unknown>;
    if (name === "get_delivery_outlook") {
      operation = "delivery-outlook";
      const selected = ids(args.ids, 8);
      const query =
        "SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject]=@project AND [System.WorkItemType]='Epic' ORDER BY [System.ChangedDate] DESC";
      const epicIds = selected.length ? selected : await queryIds(ctx.project, query, 8);
      const epics = await getWorkItemsMany(ctx.project, epicIds, ["System.Id", "System.Title"]);
      const outlooks = [];
      for (const epic of epics) {
        outlooks.push({ id: epic.id, title: epic.fields["System.Title"], forecast: await epicForecast(ctx, epic.id) });
      }
      input = { outlooks, query };
    } else if (name === "get_engineering_metrics") {
      operation = "engineering-metrics";
      const days = args.days === undefined ? 30 : Number(args.days);
      if (!Number.isInteger(days) || days < 1 || days > 365) throw new Error("Choose a measurement window of 1 to 365 days.");
      const definition = await resolvePipeline(ctx.project, String(args.pipeline ?? ""));
      const until = new Date();
      const since = new Date(until.getTime() - days * 86_400_000);
      const all = await listBuilds(ctx.project, { definitionIds: [definition.id], completed: true, top: 50 });
      const builds = all
        .filter((build) => build.finishTime && Date.parse(build.finishTime) >= since.getTime())
        .sort((a, b) => Date.parse(a.finishTime!) - Date.parse(b.finishTime!));
      const deployments = [];
      let previousSuccess: number | undefined;
      let truncated = all.length === 50;
      for (const build of builds) {
        const changes =
          build.result === "succeeded" && previousSuccess !== undefined
            ? await getChangesBetweenBuilds(ctx.project, previousSuccess, build.id)
            : [];
        truncated ||= changes.length === 200;
        deployments.push({
          id: build.id,
          finished: build.finishTime,
          status: build.result,
          url: buildUrl(ctx.project, build),
          commits: changes.map((commit) => ({ id: commit.id, time: commit.timestamp })),
        });
        if (build.result === "succeeded") previousSuccess = build.id;
      }
      input = { pipeline: definition.name, days, since: since.toISOString(), until: until.toISOString(), deployments, truncated };
    } else if (name === "get_quality_trend") {
      operation = "quality-trend";
      if (!optionalString(args.pipeline))
        throw new Error("Select the steward pipeline explicitly; unrelated pipeline snapshots cannot be combined.");
      const definition = await resolvePipeline(ctx.project, String(args.pipeline));
      const builds = await listBuilds(ctx.project, { definitionIds: [definition.id], completed: true, top: 12 });
      const snapshots: Record<string, unknown>[] = [];
      for (const build of builds) {
        const artifact = (await listBuildArtifacts(ctx.project, build.id)).find((entry) => entry.name === "StrideAITestPlan");
        if (!artifact) continue;
        const raw = await extractStewardJson(await downloadBuildArtifact(ctx.project, artifact, 4_000_000));
        if (raw === undefined) throw new Error(`Run ${build.id}: the steward artifact has no strideai-testplan.json.`);
        const pool = reportRecord(raw, "steward artifact");
        const stories = reportList(pool.stories, "artifact stories", 1000);
        const covered = stories.filter((story) => {
          const coverage = reportRecord(story.coverage, "story coverage");
          const created = reportRecord(story.created, "created coverage");
          return (
            Object.values(coverage).some((value) => typeof value === "number" && value > 0) ||
            Object.values(created).some((value) => typeof value === "number" && value > 0)
          );
        }).length;
        snapshots.push({
          date: pool.generatedAt,
          covered,
          total: stories.length,
          escaped: typeof pool.escapedBugs === "number" ? pool.escapedBugs : null,
        });
      }
      input = { snapshots };
    } else if (name === "get_ageing_report") {
      operation = "ageing";
      const states = await stateCategories(ctx.project);
      const closed = states.statesIn(["Completed", "Removed"]);
      const query = `SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject]=@project AND [System.WorkItemType] IN ${wiqlList(states.planningTypes)}${closed.length ? ` AND [System.State] NOT IN ${wiqlList(closed)}` : ""} ORDER BY [System.CreatedDate] ASC`;
      const found = await queryIds(ctx.project, query, 301);
      const items = (await getWorkItemsMany(ctx.project, found.slice(0, 300), []))
        .filter(
          (item) => !["Completed", "Removed"].includes(states.category(item.fields["System.WorkItemType"], item.fields["System.State"])),
        )
        .map((item) => ({
          id: item.id,
          title: item.fields["System.Title"],
          state: item.fields["System.State"],
          team: item.fields["System.AreaPath"],
          created: item.fields["System.CreatedDate"],
          changed: item.fields["System.ChangedDate"],
          costOfDelay: ctx.fields?.timeCriticality ? item.fields[ctx.fields.timeCriticality] : null,
        }));
      input = { items, now: new Date().toISOString(), query, truncated: found.length > 300 };
    } else {
      operation =
        name === "get_dependency_heatmap" ? "dependency-heatmap" : name === "get_system_demo_digest" ? "system-demo" : "pi-readiness";
      const scope = { pi: optionalString(args.pi) || (operation === "pi-readiness" ? "next" : "current") };
      const [board, objectives] = await Promise.all([readTool(ctx, "get_program_board", scope), readTool(ctx, "get_pi_objectives", scope)]);
      const features = reportList(board.features, "program features", 200);
      const items = await getWorkItemsMany(
        ctx.project,
        features.map((row) => Number(row.id)),
        [],
      );
      input = {
        board,
        objectives,
        fields: items.map((item) => ({
          id: item.id,
          owner: personName(item.fields["System.AssignedTo"]),
          estimated: [ctx.fields?.jobSize, ...POINT_FIELDS].some(
            (field) => field && typeof item.fields[field] === "number" && Number(item.fields[field]) > 0,
          ),
        })),
      };
    }
    const local = () => runPortfolioAnalysis(operation, input);
    const result = ctx.roleReport ? await ctx.roleReport(feature, operation, input, local) : local();
    if (typeof input.query === "string") result.basis.push({ label: "WIQL", description: input.query });
    if (input.truncated === true) {
      result.truncated = true;
      result.findings.push({ tone: "warning", text: "The query limit was reached; narrow the scope for a complete report." });
    }
    for (const table of result.tables) for (const row of table.rows) if (row.id) row.url = workItemUrl(ctx.project, row.id);
    return result;
  },
};

/**
 * One epic's forecast from its burnup. A young epic, one with nothing below it, or a burnup that fails gives a forecast
 * with an error line instead, so one epic never stops the outlook for the others.
 */
export async function epicForecast(ctx: ToolContext, id: number): Promise<Record<string, unknown>> {
  let source: Record<string, unknown>;
  try {
    source = reportRecord(JSON.parse(await ctx.runTool("get_burnup", { rootId: id, weeks: 12 })), "get_burnup");
  } catch (error) {
    return { error: `No forecast: ${errorText(error)}` };
  }
  if (source.notEnoughHistory === true) {
    const current = source.current && typeof source.current === "object" ? (source.current as Record<string, unknown>) : {};
    const unit = source.unit === "points" ? "points" : "items";
    const now =
      typeof current.done === "number" && typeof current.scope === "number" ? ` Now ${current.done} of ${current.scope} ${unit} done.` : "";
    return { error: `Too new for a forecast: it needs at least a week of history.${now}`, notEnoughHistory: true };
  }
  if (typeof source.error === "string") return { error: source.error };
  return source.forecast && typeof source.forecast === "object"
    ? (source.forecast as Record<string, unknown>)
    : { error: "No forecast was returned." };
}

async function readTool(ctx: ToolContext, name: string, args: Record<string, unknown>): Promise<Record<string, unknown>> {
  const result = reportRecord(JSON.parse(await ctx.runTool(name, args)), name);
  if (typeof result.error === "string") throw new Error(`${name}: ${result.error}`);
  return result;
}
