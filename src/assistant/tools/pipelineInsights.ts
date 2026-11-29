import { percentile } from "../../features/metrics/insights";
import type { TestObservation } from "../../features/quality/flaky";
import { t } from "../../i18n";
import {
  getBranchCommit,
  getBuildDefinition,
  getBuildTimeline,
  getChangesBetweenBuilds,
  getPullRequestWorkItemIds,
  getWorkItemIdsBetweenBuilds,
  getWorkItemsBatch,
  getWorkItemsMany,
  listBuilds,
  listPullRequests,
  listTestRunResults,
  listTestRunsForBuild,
  previewPipeline,
  PullRequest,
  pullRequestUrl,
  readRepositoryFile,
  WorkItem,
  workItemUrl,
} from "../../platform/ado";
import { defineTool, ToolDefinition } from "../chatClient";
import {
  AgentContext,
  firstLine,
  isoDate,
  optionalId,
  optionalString,
  requireString,
  resolvePipeline,
  resolveRepository,
  summarizeBuild,
  ToolArgs,
  ToolModule,
} from "../toolkit";

const repository = { type: "string", description: "Repository name." };
const pipeline = { type: "string", description: "Pipeline name or ID." };

const TOOLS: ToolDefinition[] = [
  defineTool(
    "get_release_changes",
    "Collect what changed for release notes: either between two pipeline runs (commits and work items), or the pull requests completed in a date range with their linked work items.",
    {
      fromRun: { type: "integer", description: "Earlier pipeline run ID." },
      toRun: { type: "integer", description: "Later pipeline run ID." },
      repository,
      since: { type: "string", description: "Start date (YYYY-MM-DD). Defaults to 14 days ago." },
      until: { type: "string", description: "End date (YYYY-MM-DD). Defaults to today." },
      targetBranch: { type: "string", description: "Only pull requests merged into this branch, for example main." },
    },
  ),
  defineTool(
    "get_pipeline_yaml",
    "Read a YAML pipeline's definition file with line numbers, its repository and branch, and its variable names (never values). With expand, also the fully expanded YAML including templates.",
    {
      pipeline,
      expand: { type: "boolean" },
    },
    ["pipeline"],
  ),
  defineTool(
    "validate_pipeline_yaml",
    "Check a proposed version of a YAML pipeline without running it. Returns whether it is valid and the error otherwise.",
    {
      pipeline,
      yaml: { type: "string", description: "Complete proposed YAML of the pipeline's main file." },
      branch: { type: "string" },
    },
    ["pipeline", "yaml"],
  ),
  defineTool(
    "get_pipeline_health",
    "Reliability of a pipeline over its recent runs: success rate, trend, duration, and the steps that fail most often with their errors.",
    {
      pipeline,
      branch: { type: "string" },
      runs: { type: "integer", description: "Recent runs to analyse, 5 to 50. Default 20." },
    },
    ["pipeline"],
  ),
  defineTool(
    "find_flaky_tests",
    "Find tests that fail in some runs of a pipeline and pass in others, and tests that keep failing.",
    {
      pipeline,
      branch: { type: "string" },
      runs: { type: "integer", description: "Recent runs to analyse, 5 to 30. Default 15." },
    },
    ["pipeline"],
  ),
];

export const pipelineInsightTools: ToolModule = {
  tools: TOOLS,
  label,
  run,
};

function label(name: string, args: ToolArgs): string | undefined {
  const str = (key: string) => String(args[key] ?? "").trim();
  switch (name) {
    case "get_release_changes":
      return t("toolReleaseChanges");
    case "get_pipeline_yaml":
      return t("toolPipelineYaml", { pipeline: str("pipeline") });
    case "validate_pipeline_yaml":
      return t("toolValidateYaml", { pipeline: str("pipeline") });
    case "get_pipeline_health":
      return t("toolPipelineHealth", { pipeline: str("pipeline") });
    case "find_flaky_tests":
      return t("toolFlakyTests", { pipeline: str("pipeline") });
    default:
      return undefined;
  }
}

async function run(ctx: AgentContext, name: string, args: ToolArgs): Promise<unknown> {
  switch (name) {
    case "get_release_changes":
      return releaseChanges(ctx, args);
    case "get_pipeline_yaml":
      return pipelineYaml(ctx, args);
    case "validate_pipeline_yaml":
      return validateYaml(ctx, args);
    case "get_pipeline_health":
      return pipelineHealth(ctx, args);
    case "find_flaky_tests":
      return flakyTests(ctx, args);
    default:
      return undefined;
  }
}

async function releaseChanges(ctx: AgentContext, args: ToolArgs) {
  const { project } = ctx;
  const fromRun = optionalId(args.fromRun);
  const toRun = optionalId(args.toRun);
  const workItemFields = ["System.Id", "System.WorkItemType", "System.Title", "System.State", "System.Tags"];
  const describeItems = (items: WorkItem[]) =>
    items.map((item) => ({
      id: item.id,
      type: item.fields["System.WorkItemType"],
      title: item.fields["System.Title"],
      state: item.fields["System.State"],
      tags: item.fields["System.Tags"] || undefined,
      url: workItemUrl(project, item.id),
    }));

  if (fromRun && toRun) {
    const [changes, workItemIds] = await Promise.all([
      getChangesBetweenBuilds(project, fromRun, toRun),
      getWorkItemIdsBetweenBuilds(project, fromRun, toRun).catch(() => [] as number[]),
    ]);
    const items = workItemIds.length ? await getWorkItemsBatch(project, workItemIds.slice(0, 200), workItemFields) : [];
    return {
      range: { fromRun, toRun },
      commits: changes.map((change) => ({
        id: change.id.slice(0, 8),
        message: firstLine(change.message),
        author: change.author?.displayName,
        date: change.timestamp,
      })),
      pullRequests: [...new Set(changes.map((change) => /Merged PR (\d+)/i.exec(change.message || "")?.[1]).filter(Boolean))].map(Number),
      workItems: describeItems(items),
    };
  }

  const since = isoDate(args.since, new Date(Date.now() - 14 * 86_400_000));
  const until = isoDate(args.until, new Date());
  const repo = optionalString(args.repository) ? await resolveRepository(ctx, args.repository) : undefined;
  const target = optionalString(args.targetBranch)
    ?.replace(/^refs\/heads\//, "")
    .toLowerCase();
  const completed: PullRequest[] = [];
  for (let page = 0; page < 4; page++) {
    const batch = await listPullRequests(project, { repositoryId: repo?.id, status: "completed", top: 50, skip: page * 50 });
    completed.push(...batch);
    if (batch.length < 50) break;
  }
  const inRange = completed
    .filter((pr) => {
      const closed = (pr.closedDate || "").slice(0, 10);
      return closed >= since && closed <= until && (!target || pr.targetRefName.replace(/^refs\/heads\//, "").toLowerCase() === target);
    })
    .slice(0, 80);
  const links = await Promise.all(inRange.map((pr) => getPullRequestWorkItemIds(project, pr).catch(() => [] as number[])));
  const allIds = [...new Set(links.flat())];
  const items = allIds.length ? await getWorkItemsMany(project, allIds.slice(0, 400), workItemFields) : [];
  return {
    range: { since, until, repository: repo?.name, targetBranch: target },
    pullRequests: inRange.map((pr, index) => ({
      id: pr.pullRequestId,
      title: pr.title,
      repository: pr.repository.name,
      author: pr.createdBy?.displayName,
      closed: pr.closedDate?.slice(0, 10),
      target: pr.targetRefName.replace(/^refs\/heads\//, ""),
      workItems: links[index],
      url: pullRequestUrl(project, pr),
    })),
    workItems: describeItems(items),
    note: inRange.length ? undefined : "No pull requests were completed in this range.",
  };
}

async function pipelineYaml(ctx: AgentContext, args: ToolArgs) {
  const { project } = ctx;
  const found = await resolvePipeline(project, requireString(String(args.pipeline ?? ""), "pipeline"));
  const definition = await getBuildDefinition(project, found.id);
  const variables = Object.entries(definition.variables || {}).map(([name, value]) => ({
    name,
    secret: value.isSecret || undefined,
    settableAtQueueTime: value.allowOverride || undefined,
  }));
  if (!definition.process?.yamlFilename)
    return {
      pipeline: definition.name,
      id: definition.id,
      note: "This is a classic (designer) pipeline, so it has no YAML file.",
      variables,
    };
  const file = definition.process.yamlFilename.startsWith("/") ? definition.process.yamlFilename : `/${definition.process.yamlFilename}`;
  const base = {
    pipeline: definition.name,
    id: definition.id,
    repository: definition.repository?.name,
    branch: definition.repository?.defaultBranch?.replace(/^refs\/heads\//, ""),
    file,
    variables,
  };
  if (definition.repository?.type !== "TfsGit" || !definition.repository.id) {
    return { ...base, note: `The YAML file is in a ${definition.repository?.type || "external"} repository, which StrideAI cannot read.` };
  }
  const commit = definition.repository.defaultBranch
    ? await getBranchCommit(project, definition.repository.id, definition.repository.defaultBranch)
    : undefined;
  const yaml = await readRepositoryFile(project, definition.repository.id, file, commit);
  const lines = yaml.content.split(/\r?\n/);
  let expanded: string | undefined;
  if (args.expand === true) {
    expanded = await previewPipeline(project, definition.id)
      .then((preview) => preview.finalYaml || "")
      .catch((error: unknown) => `Could not expand: ${error instanceof Error ? error.message : String(error)}`);
    if (expanded.length > 15000) expanded = `${expanded.slice(0, 15000)}…[truncated]`;
  }
  return {
    ...base,
    totalLines: lines.length,
    content: lines
      .slice(0, 400)
      .map((line, index) => `${index + 1}: ${line}`)
      .join("\n"),
    expandedYaml: expanded,
  };
}

async function validateYaml(ctx: AgentContext, args: ToolArgs) {
  const found = await resolvePipeline(ctx.project, requireString(String(args.pipeline ?? ""), "pipeline"));
  const yaml = requireString(args.yaml, "yaml");
  try {
    const preview = await previewPipeline(ctx.project, found.id, yaml, optionalString(args.branch));
    const final = preview.finalYaml || "";
    return { valid: true, pipeline: found.name, expandedLines: final.split(/\r?\n/).length, expandedStart: final.slice(0, 2000) };
  } catch (error) {
    return {
      valid: false,
      pipeline: found.name,
      error: (error instanceof Error ? error.message : String(error)).replace(/^Azure DevOps request failed \(\d+\): /, ""),
    };
  }
}

async function pipelineHealth(ctx: AgentContext, args: ToolArgs) {
  const { project } = ctx;
  const found = await resolvePipeline(project, requireString(String(args.pipeline ?? ""), "pipeline"));
  const count = Math.max(5, Math.min(50, typeof args.runs === "number" ? Math.floor(args.runs) : 20));
  const runs = (await listBuilds(project, { definitionIds: [found.id], branch: optionalString(args.branch), top: count })).filter(
    (run) => run.status === "completed",
  );
  if (!runs.length) return { pipeline: found.name, note: "No completed runs were found." };
  const results: Record<string, number> = {};
  for (const run of runs) results[run.result || "unknown"] = (results[run.result || "unknown"] || 0) + 1;
  const rate = (list: typeof runs) =>
    list.length ? Math.round((list.filter((run) => run.result === "succeeded").length / list.length) * 100) : undefined;
  const half = Math.floor(runs.length / 2);
  const minutes = runs
    .map((run) => (run.startTime && run.finishTime ? (Date.parse(run.finishTime) - Date.parse(run.startTime)) / 60000 : undefined))
    .filter((value): value is number => value !== undefined && value >= 0);
  const failed = runs.filter((run) => run.result === "failed" || run.result === "partiallySucceeded").slice(0, 8);
  const failures = new Map<string, { step: string; count: number; lastError?: string; lastRun: number }>();
  await Promise.all(
    failed.map(async (run) => {
      const records = await getBuildTimeline(project, run.id).catch(() => []);
      for (const record of records) {
        if (record.type !== "Task" || record.result !== "failed") continue;
        const step = record.name || "Unknown step";
        const entry = failures.get(step) || { step, count: 0, lastRun: run.id };
        entry.count++;
        if (run.id >= entry.lastRun) {
          entry.lastRun = run.id;
          entry.lastError = (record.issues || []).find((issue) => issue.type === "error")?.message?.slice(0, 300) || entry.lastError;
        }
        failures.set(step, entry);
      }
    }),
  );
  const lastFailure = runs.find((run) => run.result === "failed");
  return {
    pipeline: found.name,
    branch: optionalString(args.branch),
    runs: runs.length,
    successRatePercent: rate(runs),
    recentSuccessRatePercent: rate(runs.slice(0, half)),
    olderSuccessRatePercent: rate(runs.slice(half)),
    results,
    durationMinutes: minutes.length
      ? { median: Math.round(percentile(minutes, 50) || 0), p85: Math.round(percentile(minutes, 85) || 0), latest: Math.round(minutes[0]) }
      : undefined,
    topFailingSteps: [...failures.values()].sort((a, b) => b.count - a.count).slice(0, 8),
    failedRunsAnalysed: failed.length,
    lastFailure: lastFailure ? summarizeBuild(project, lastFailure) : undefined,
  };
}

async function flakyTests(ctx: AgentContext, args: ToolArgs) {
  const { project } = ctx;
  const found = await resolvePipeline(project, requireString(String(args.pipeline ?? ""), "pipeline"));
  const count = Math.max(5, Math.min(30, typeof args.runs === "number" ? Math.floor(args.runs) : 15));
  const runs = (await listBuilds(project, { definitionIds: [found.id], branch: optionalString(args.branch), top: count })).filter(
    (run) => run.status === "completed",
  );
  const observations: TestObservation[] = [];
  let complete = true;
  for (let index = 0; index < runs.length; index += 5) {
    await Promise.all(
      runs.slice(index, index + 5).map(async (run) => {
        const testRuns = await listTestRunsForBuild(project, run.id);
        if (testRuns.length > 5) complete = false;
        for (const testRun of testRuns.slice(0, 5)) {
          const results = await listTestRunResults(project, testRun.id, undefined, 200);
          if (results.length >= 200) complete = false;
          observations.push(
            ...results.map((result) => ({
              buildId: run.id,
              test: result.automatedTestName || result.testCaseTitle || "",
              outcome: result.outcome || "",
              error: result.errorMessage,
            })),
          );
        }
      }),
    );
  }
  const { flakyObservations } = await import("../../features/quality/flaky");
  const evidence = flakyObservations(
    runs.map((run) => run.id),
    observations,
    complete,
  );
  return evidence.runsWithTests
    ? { pipeline: found.name, ...evidence }
    : { pipeline: found.name, runsChecked: runs.length, note: "These runs published no observed passing or failing test outcomes." };
}
