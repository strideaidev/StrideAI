import { defineTool } from "../../assistant/chatClient";
import type { RoleFeatureId } from "../rolePacks/report";
export const PORTFOLIO_TOOL_FEATURES: Readonly<Record<string, RoleFeatureId>> = {
  get_delivery_outlook: "manager",
  get_engineering_metrics: "manager",
  get_quality_trend: "manager",
  get_ageing_report: "manager",
  get_leadership_digest: "manager",
  get_pi_readiness: "rte",
  get_dependency_heatmap: "rte",
  get_system_demo_digest: "rte",
};

const pipeline = { type: "string", description: "An explicitly selected deployment pipeline, not an arbitrary CI pipeline." };

const pi = { type: "string", description: "Current, next, previous, or an exact PI name/path." };

export const TOOLS = [
  defineTool(
    "get_delivery_outlook",
    "Visual delivery outlook for up to eight epics, with observed-pace ranges and scope-growth risk; no invented confidence probability.",
    {
      ids: { type: "array", items: { type: "integer" }, maxItems: 8 },
    },
  ),
  defineTool(
    "get_engineering_metrics",
    "DORA-style engineering measures for an explicitly selected deployment pipeline, with formulas, dates, source runs, and unknowns. Never equate arbitrary CI builds with production deployments.",
    {
      pipeline,
      days: { type: "integer", minimum: 1, maximum: 365 },
    },
    ["pipeline"],
  ),
  defineTool(
    "get_quality_trend",
    "Visual quality coverage observations from historical StrideAITestPlan steward artifacts. Missing history and escaped-bug counts stay unknown.",
    {
      pipeline: { type: "string", description: "Pipeline that publishes the StrideAITestPlan artifact." },
    },
    ["pipeline"],
  ),
  defineTool(
    "get_ageing_report",
    "Visual ageing and cost-of-delay score for open backlog items across teams; scores are not fabricated currency.",
    {},
  ),
  defineTool(
    "get_leadership_digest",
    "Monthly leadership facts and a document action: portfolio outlook, ageing, and optionally an explicitly selected deployment pipeline.",
    { pipeline },
  ),
  defineTool(
    "get_pi_readiness",
    "PI readiness by feature: stories, estimates, owners, scheduling and dependency gaps, plus mapped business-value predictability.",
    { pi },
  ),
  defineTool(
    "get_dependency_heatmap",
    "Visual cross-team dependency heatmap with each at-risk or critical prerequisite linked to its consuming feature.",
    { pi },
  ),
  defineTool(
    "get_system_demo_digest",
    "System demo facts by feature and team with readiness gaps and a document action; completion is not acceptance.",
    { pi },
  ),
];
