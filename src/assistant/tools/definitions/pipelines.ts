// What the model sees of these tools (definitions, labels, which of them change Azure DevOps) loads with the page;
// the code that runs them (../pipelines.ts) loads the first time one of them runs.
import { defineTool, ToolDefinition } from "../../chatClient";
import { lazyToolModule } from "../../lazyModule";
import type { ToolArgs, ToolModule } from "../../toolkit";
import { t } from "../../../i18n";

export const PIPELINE_TOOLS: ToolDefinition[] = [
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

export function pipelineToolLabel(name: string, args: ToolArgs): string | undefined {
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

export const DEFINITIONS: Omit<ToolModule, "run"> = {
  tools: PIPELINE_TOOLS,
  writeTools: {
    run_pipeline: "pipelines",
    cancel_pipeline_run: "pipelines",
    retry_pipeline_stage: "pipelines",
    decide_pipeline_approval: "pipelines",
    decide_release_approval: "pipelines",
  },
  label: pipelineToolLabel,
};

export const pipelineTools: ToolModule = lazyToolModule(
  DEFINITIONS,
  async () => (await import(/* webpackChunkName: "core-tools" */ "../pipelines")).pipelineTools,
);
