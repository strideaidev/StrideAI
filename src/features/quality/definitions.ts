import { defineTool } from "../../assistant/chatClient";
import type { ToolDefinition } from "../../assistant/chatClient";
import type { RoleFeatureId } from "../rolePacks/report";
import en from "./tools.en";
export const QUALITY_TOOL_FEATURES: Readonly<Record<string, RoleFeatureId>> = {
  get_test_pool: "qa-quality",
  review_test_cases: "qa-quality",
  sign_off_feature: "qa-quality",
  get_quality_insights: "qa-insights",
  triage_bugs: "qa-insights",
  pick_regression: "qa-insights",
  create_exploratory_charter: "qa-insights",
  get_quality_digest: "pipeline-quality",
};

export const TOOLS: ToolDefinition[] = [
  defineTool("get_test_pool", en.toolPool, {
    planId: { type: "integer", description: "Test plan ID. Defaults to the active StrideAI Test Pool plan." },
    stewardPipeline: { type: "string", description: "Optional pipeline that publishes the test steward's historical coverage artifact." },
    historyRuns: { type: "integer", description: "Recent steward runs to inspect, 1 to 10. Default 5." },
  }),
  defineTool(
    "review_test_cases",
    en.toolReview,
    {
      ids: { type: "array", items: { type: "integer" }, description: "Test Case work item IDs from the needs-review queue; up to 100." },
    },
    ["ids"],
  ),
  defineTool(
    "sign_off_feature",
    en.toolSignOff,
    {
      featureId: { type: "integer", description: "Feature work item ID." },
      planId: { type: "integer", description: "Optional active test plan ID; defaults to StrideAI Test Pool." },
    },
    ["featureId"],
  ),
  defineTool(
    "get_quality_insights",
    en.toolInsights,
    {
      pipeline: { type: "string", description: "Pipeline name or ID." },
      branch: { type: "string", description: "Optional branch to analyse." },
      runs: { type: "integer", description: "Completed runs to inspect, 5 to 30. Default 15." },
    },
    ["pipeline"],
  ),
  defineTool("triage_bugs", en.toolBugs, {
    days: { type: "integer", description: "New-bug window in days, 1 to 90. Default 14." },
    limit: { type: "integer", description: "Recent bugs to inspect, 1 to 100. Default 30." },
  }),
  defineTool("pick_regression", en.toolRegression, {
    pipeline: { type: "string", description: "Optional pipeline; changed work items are read between recent completed runs." },
    workItemIds: { type: "array", items: { type: "integer" }, description: "Release or change work item IDs, if already known." },
    planId: { type: "integer", description: "Test plan for the proposed dynamic suite; defaults to StrideAI Test Pool." },
    maxTests: { type: "integer", description: "Candidate cap, 1 to 150. Default 50." },
    runs: { type: "integer", description: "Completed pipeline runs for flaky evidence, 5 to 30. Default 15." },
  }),
  defineTool(
    "create_exploratory_charter",
    en.toolCharter,
    {
      storyId: { type: "integer", description: "Work item to ground the charter in." },
      timeboxMinutes: { type: "integer", description: "Session duration, 10 to 480 minutes. Default 60." },
      areas: { type: "array", items: { type: "string" }, description: "Optional areas to explore." },
      risks: { type: "array", items: { type: "string" }, description: "Optional known risks and boundaries." },
      wikiPath: { type: "string", description: "Optional wiki page path for the approved save action." },
    },
    ["storyId"],
  ),
  defineTool("get_quality_digest", en.toolDigest, {
    planId: { type: "integer", description: "Optional test plan ID; defaults to the active StrideAI Test Pool plan." },
    pipeline: { type: "string", description: "Optional pipeline for recent failures and existing flaky-test analysis." },
    stewardPipeline: { type: "string", description: "Optional pipeline that publishes the StrideAI test steward artifact." },
    runs: { type: "integer", description: "Completed runs to inspect, 5 to 30. Default 15." },
    historyRuns: { type: "integer", description: "Steward artifact runs to read, 1 to 30. Default 10." },
  }),
];
