import {
  buildUrl,
  cancelBuild,
  findBuildDefinitions,
  findReleaseDefinitions,
  getBuild,
  getBuildLogTail,
  getBuildTimeline,
  getRelease,
  listBuilds,
  listPipelineApprovals,
  listReleaseApprovals,
  listReleases,
  queueBuild,
  Release,
  retryBuildStage,
  TimelineRecord,
  getPipelineApprovalStatus,
  getReleaseApprovalStatus,
  updatePipelineApproval,
  updateReleaseApproval,
} from "../../platform/ado";
import { defineTool, ToolDefinition } from "../chatClient";
import { AgentContext, optionalString, requireId, requireString, resolvePipeline, summarizeBuild, ToolArgs, ToolModule } from "../toolkit";
import { t } from "../../i18n";
import { errorText } from "../../lib/errors";

const PIPELINE_TOOLS: ToolDefinition[] = [
  defineTool("list_pipeline_runs", "List recent pipeline runs (builds), newest first.", {
    pipeline: { type: "string", description: "Pipeline name or part of it" },
    branch: { type: "string", description: "Branch name, for example main" },
    result: { type: "string", enum: ["failed", "succeeded", "partiallySucceeded", "canceled"] },
    inProgress: { type: "boolean", description: "Only runs that are still running" },
    top: { type: "integer", description: "Maximum results, up to 50" },
  }),
  defineTool(
    "get_pipeline_run",
    "Read a pipeline run: stages (with ref names for retry), jobs, checks, failed tasks with errors, and the end of failed task logs.",
    {
      id: { type: "integer", description: "Run (build) ID" },
    },
    ["id"],
  ),
  defineTool(
    "run_pipeline",
    "Queue a new run of a pipeline. The user must approve it.",
    {
      pipeline: { type: "string", description: "Pipeline name or ID" },
      branch: { type: "string", description: "Branch to build, for example main. Defaults to the pipeline's default branch." },
      parameters: { type: "object", description: "YAML runtime parameters as name to value", additionalProperties: { type: "string" } },
      variables: {
        type: "object",
        description: "Variables that are settable at queue time, as name to value",
        additionalProperties: { type: "string" },
      },
    },
    ["pipeline"],
  ),
  defineTool(
    "cancel_pipeline_run",
    "Cancel a running pipeline run. The user must approve it.",
    {
      id: { type: "integer", description: "Run (build) ID" },
    },
    ["id"],
  ),
  defineTool(
    "retry_pipeline_stage",
    "Retry a failed or canceled stage of a YAML pipeline run. The user must approve it.",
    {
      id: { type: "integer", description: "Run (build) ID" },
      stage: { type: "string", description: "Stage name or ref name from get_pipeline_run" },
      retryAllJobs: { type: "boolean", description: "Retry all jobs instead of only failed ones" },
    },
    ["id", "stage"],
  ),
  defineTool("list_releases", "List recent classic releases with their stage statuses.", {
    definition: { type: "string", description: "Release pipeline name" },
    top: { type: "integer", description: "Maximum results, up to 30" },
  }),
  defineTool(
    "get_release",
    "Read a classic release: stages, pending approvals, failed tasks, and errors.",
    {
      id: { type: "integer", description: "Release ID" },
    },
    ["id"],
  ),
  defineTool("list_pending_approvals", "List pending YAML pipeline approvals and checks and classic release approvals."),
  defineTool(
    "decide_pipeline_approval",
    "Approve or reject a pending YAML pipeline approval. The user must approve it.",
    {
      approvalId: { type: "string" },
      decision: { type: "string", enum: ["approve", "reject"] },
      comment: { type: "string" },
      summary: { type: "string", description: "One line shown to the user, for example: Deploy Orders API run 20261106.3 to Production" },
    },
    ["approvalId", "decision", "summary"],
  ),
  defineTool(
    "decide_release_approval",
    "Approve or reject a pending classic release approval. The user must approve it.",
    {
      approvalId: { type: "integer" },
      decision: { type: "string", enum: ["approve", "reject"] },
      comment: { type: "string" },
      summary: { type: "string", description: "One line shown to the user, for example: Release-42 to Production" },
    },
    ["approvalId", "decision", "summary"],
  ),
];

export const pipelineTools: ToolModule = {
  tools: PIPELINE_TOOLS,
  writeTools: {
    run_pipeline: "pipelines",
    cancel_pipeline_run: "pipelines",
    retry_pipeline_stage: "pipelines",
    decide_pipeline_approval: "pipelines",
    decide_release_approval: "pipelines",
  },
  label: pipelineToolLabel,
  run: runPipelineTool,
};

function pipelineToolLabel(name: string, args: ToolArgs): string | undefined {
  const str = (key: string) => String(args[key] ?? "").trim();
  switch (name) {
    case "run_pipeline":
      return t("toolRunPipeline", { pipeline: str("pipeline") });
    case "cancel_pipeline_run":
      return t("toolCancelRun", { id: str("id") });
    case "retry_pipeline_stage":
      return t("toolRetryStage", { stage: str("stage"), id: str("id") });
    case "list_pipeline_runs":
      return t("toolListRuns");
    case "get_pipeline_run":
      return t("toolReadRun", { id: str("id") });
    case "list_releases":
      return t("toolListReleases");
    case "get_release":
      return t("toolReadRelease", { id: str("id") });
    case "list_pending_approvals":
      return t("toolListApprovals");
    case "decide_pipeline_approval":
    case "decide_release_approval":
      return t(args.decision === "reject" ? "toolRejectApproval" : "toolApproveApproval", { summary: str("summary") });
    default:
      return undefined;
  }
}

async function runPipelineTool(ctx: AgentContext, name: string, args: ToolArgs): Promise<unknown> {
  const { project } = ctx;
  switch (name) {
    case "run_pipeline": {
      const definition = await resolvePipeline(project, requireString(String(args.pipeline ?? ""), "pipeline"));
      const run = await queueBuild(
        project,
        definition.id,
        optionalString(args.branch),
        stringMap(args.variables),
        stringMap(args.parameters),
      );
      return { ok: true, ...summarizeBuild(project, { ...run, definition: run.definition || definition }) };
    }
    case "cancel_pipeline_run": {
      const run = await cancelBuild(project, requireId(args.id));
      return { ok: true, ...summarizeBuild(project, run) };
    }
    case "retry_pipeline_stage": {
      const id = requireId(args.id);
      const wanted = requireString(args.stage, "stage").toLowerCase();
      const stages = (await getBuildTimeline(project, id)).filter((record) => record.type === "Stage");
      const stage = stages.find((record) => record.identifier?.toLowerCase() === wanted || record.name?.toLowerCase() === wanted);
      if (!stage?.identifier) {
        return {
          error: `Stage '${args.stage}' was not found in run ${id}.`,
          stages: stages.map((record) => ({ name: record.name, ref: record.identifier, result: record.result })),
        };
      }
      await retryBuildStage(project, id, stage.identifier, args.retryAllJobs === true);
      return { ok: true, runId: id, stage: stage.name, url: buildUrl(project, { id, buildNumber: "" }) };
    }
    case "list_pipeline_runs": {
      let definitionIds: number[] | undefined;
      const pipeline = optionalString(args.pipeline);
      if (pipeline) {
        const definitions = await findBuildDefinitions(project, pipeline);
        if (!definitions.length) return { error: `No pipeline matches '${pipeline}'.` };
        definitionIds = definitions.slice(0, 10).map((definition) => definition.id);
      }
      const runs = await listBuilds(project, {
        definitionIds,
        branch: optionalString(args.branch),
        result: ["failed", "succeeded", "partiallySucceeded", "canceled"].includes(String(args.result)) ? String(args.result) : undefined,
        inProgress: args.inProgress === true,
        top: typeof args.top === "number" ? args.top : undefined,
      });
      return { count: runs.length, runs: runs.map((run) => summarizeBuild(project, run)) };
    }
    case "get_pipeline_run":
      return pipelineRun(ctx, requireId(args.id));
    case "list_releases": {
      let definitionId: number | undefined;
      const definition = optionalString(args.definition);
      if (definition) {
        const definitions = await findReleaseDefinitions(project, definition);
        if (!definitions.length) return { error: `No release pipeline matches '${definition}'.` };
        definitionId = definitions[0].id;
      }
      const releases = await listReleases(project, definitionId, typeof args.top === "number" ? args.top : 10);
      return { count: releases.length, releases: releases.map(summarizeRelease) };
    }
    case "get_release": {
      const release = await getRelease(project, requireId(args.id));
      return { ...summarizeRelease(release), stages: (release.environments || []).map(releaseStageDetails) };
    }
    case "list_pending_approvals": {
      const [pipelineApprovals, releaseApprovals] = await Promise.all([
        listPipelineApprovals(project)
          .then((list) => list.slice(0, 25).map(summarizePipelineApproval))
          .catch((error: unknown) => ({ error: errorText(error) })),
        listReleaseApprovals(project)
          .then((list) => list.slice(0, 25).map(summarizeReleaseApproval))
          .catch((error: unknown) => ({ error: errorText(error) })),
      ]);
      return { pipelineApprovals, releaseApprovals };
    }
    case "decide_pipeline_approval": {
      const approvalId = requireString(args.approvalId, "approvalId");
      const status = decisionStatus(args.decision);
      try {
        await updatePipelineApproval(project, approvalId, status, optionalString(args.comment) || "");
      } catch (error) {
        return decidedAlready(error, await getPipelineApprovalStatus(project, approvalId).catch(() => undefined), approvalId);
      }
      return { ok: true, approvalId, status };
    }
    case "decide_release_approval": {
      const approvalId = requireId(args.approvalId);
      const status = decisionStatus(args.decision);
      try {
        await updateReleaseApproval(project, approvalId, status, optionalString(args.comment) || "");
      } catch (error) {
        return decidedAlready(error, await getReleaseApprovalStatus(project, approvalId).catch(() => undefined), approvalId);
      }
      return { ok: true, approvalId, status };
    }
    default:
      return undefined;
  }
}

/** An approval someone already decided, or that expired, isn't an error to retry: say what happened to it. */
function decidedAlready(error: unknown, current: string | undefined, approvalId: string | number) {
  if (!current || /^pending$/i.test(current)) throw error;
  return { ok: false, approvalId, status: current, note: `This approval is no longer waiting: it is ${current}.` };
}

function decisionStatus(decision: unknown): "approved" | "rejected" {
  if (decision === "approve") return "approved";
  if (decision === "reject") return "rejected";
  throw new Error("decision must be 'approve' or 'reject'.");
}

const TIMELINE_TYPES = new Set(["Stage", "Phase", "Job", "Checkpoint", "Checkpoint.Approval"]);

async function pipelineRun(ctx: AgentContext, id: number) {
  const { project } = ctx;
  const [run, records] = await Promise.all([getBuild(project, id), getBuildTimeline(project, id).catch(() => [] as TimelineRecord[])]);
  const ordered = [...records].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const failedTasks = ordered.filter((record) => record.type === "Task" && record.result === "failed").slice(0, 3);
  const tasks = await Promise.all(
    failedTasks.map(async (task) => ({
      task: task.name,
      errors: (task.issues || [])
        .filter((issue) => issue.type === "error")
        .slice(0, 10)
        .map((issue) => (issue.message || "").slice(0, 600)),
      logTail: task.log ? await getBuildLogTail(project, id, task.log.id).catch(() => "") : "",
    })),
  );
  return {
    ...summarizeBuild(project, run),
    timeline: ordered
      .filter((record) => TIMELINE_TYPES.has(record.type || ""))
      .slice(0, 40)
      .map((record) => ({
        type: record.type,
        name: record.name,
        ref: record.type === "Stage" ? record.identifier : undefined,
        state: record.state,
        result: record.result,
      })),
    otherErrors: ordered
      .filter((record) => record.type !== "Task")
      .flatMap((record) =>
        (record.issues || [])
          .filter((issue) => issue.type === "error")
          .map((issue) => `${record.name}: ${(issue.message || "").slice(0, 400)}`),
      )
      .slice(0, 15),
    failedTasks: tasks,
  };
}

function summarizeRelease(release: Release) {
  return {
    id: release.id,
    name: release.name,
    pipeline: release.releaseDefinition?.name,
    status: release.status,
    created: release.createdOn,
    createdBy: release.createdBy?.displayName,
    stages: (release.environments || []).map((environment) => ({ name: environment.name, status: environment.status })),
    url: release._links?.web?.href,
  };
}

function releaseStageDetails(environment: NonNullable<Release["environments"]>[number]) {
  const lastAttempt = environment.deploySteps?.[environment.deploySteps.length - 1];
  const tasks = (lastAttempt?.releaseDeployPhases || []).flatMap((phase) => (phase.deploymentJobs || []).flatMap((job) => job.tasks || []));
  return {
    name: environment.name,
    status: environment.status,
    pendingApprovals: (environment.preDeployApprovals || [])
      .filter((approval) => approval.status === "pending")
      .map((approval) => ({ id: approval.id, approver: approval.approver?.displayName })),
    failedTasks: tasks
      .filter((task) => task.status === "failed" || (task.issues || []).some((issue) => (issue.issueType || "").toLowerCase() === "error"))
      .slice(0, 5)
      .map((task) => ({
        name: task.name,
        status: task.status,
        errors: (task.issues || [])
          .filter((issue) => (issue.issueType || "").toLowerCase() === "error")
          .slice(0, 8)
          .map((issue) => (issue.message || "").slice(0, 600)),
      })),
  };
}

interface RawPipelineApproval {
  id?: string;
  status?: string;
  createdOn?: string;
  instructions?: string;
  minRequiredApprovers?: number;
  steps?: { assignedApprover?: { displayName?: string }; status?: string }[];
  pipeline?: { name?: string; owner?: { id?: number; name?: string; _links?: { web?: { href?: string } } } };
}

function summarizePipelineApproval(raw: unknown) {
  const approval = raw as RawPipelineApproval;
  return {
    approvalId: approval.id,
    status: approval.status,
    pipeline: approval.pipeline?.name,
    run: approval.pipeline?.owner?.name,
    runId: approval.pipeline?.owner?.id,
    instructions: approval.instructions,
    minRequiredApprovers: approval.minRequiredApprovers,
    approvers: (approval.steps || []).map((step) => `${step.assignedApprover?.displayName || "?"} (${step.status || "pending"})`),
    created: approval.createdOn,
    url: approval.pipeline?.owner?._links?.web?.href,
  };
}

interface RawReleaseApproval {
  id?: number;
  approvalType?: string;
  createdOn?: string;
  approver?: { displayName?: string };
  release?: { id?: number; name?: string; _links?: { web?: { href?: string } } };
  releaseDefinition?: { name?: string };
  releaseEnvironment?: { name?: string };
}

function summarizeReleaseApproval(raw: unknown) {
  const approval = raw as RawReleaseApproval;
  return {
    approvalId: approval.id,
    type: approval.approvalType,
    release: approval.release?.name,
    releaseId: approval.release?.id,
    pipeline: approval.releaseDefinition?.name,
    stage: approval.releaseEnvironment?.name,
    approver: approval.approver?.displayName,
    created: approval.createdOn,
    url: approval.release?._links?.web?.href,
  };
}

function stringMap(value: unknown): Record<string, string> | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([key, item]) => [key, String(item)]));
}
