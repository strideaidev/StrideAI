// What the model sees of these tools (definitions, labels, which of them change Azure DevOps) loads with the page;
// the code that runs them (../pipelineInsights.ts) loads the first time one of them runs.
import { defineTool, ToolDefinition } from "../../chatClient";
import { lazyToolModule } from "../../lazyModule";
import type { ToolArgs, ToolModule } from "../../toolkit";
import { t } from "../../../i18n";

export const repository = { type: "string", description: "Repository name." };
export const pipeline = { type: "string", description: "Pipeline name or ID." };

export const TOOLS: ToolDefinition[] = [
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

export function label(name: string, args: ToolArgs): string | undefined {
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

export const DEFINITIONS: Omit<ToolModule, "run"> = {
  tools: TOOLS,
  label: label,
};

export const pipelineInsightTools: ToolModule = lazyToolModule(
  DEFINITIONS,
  async () => (await import(/* webpackChunkName: "core-tools" */ "../pipelineInsights")).pipelineInsightTools,
);
