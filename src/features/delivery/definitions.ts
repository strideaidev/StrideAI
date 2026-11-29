import { defineTool } from "../../assistant/chatClient";
import type { ToolDefinition } from "../../assistant/chatClient";
import type { RoleFeatureId } from "../rolePacks/report";
import en from "./messages.en";
export const DELIVERY_TOOL_FEATURES: Readonly<Record<string, RoleFeatureId>> = {
  get_release_readiness: "product-owner",
  review_acceptance: "product-owner",
  get_feature_outcomes: "product-owner",
  get_demo_digest: "product-owner",
  get_sprint_risks: "scrum-master",
  get_impediments: "scrum-master",
  get_retro_facts: "scrum-master",
  get_standup_brief: "scrum-master",
};

export const DEFINITIONS: ToolDefinition[] = [
  defineTool("get_release_readiness", en.toolReleaseReadiness, {
    team: { type: "string", description: "Team name. Defaults to the current team." },
    sprint: { type: "string", description: "Sprint name/path, or current, previous, or next. Defaults to current." },
    featureIds: {
      type: "array",
      items: { type: "integer" },
      description: "Optional feature IDs to narrow the selected sprint (up to 80).",
    },
  }),
  defineTool(
    "review_acceptance",
    en.toolReviewAcceptance,
    {
      id: { type: "integer", description: "Work item whose acceptance criteria should be reviewed." },
    },
    ["id"],
  ),
  defineTool(
    "get_feature_outcomes",
    en.toolFeatureOutcomes,
    {
      ids: { type: "array", items: { type: "integer" }, description: "Feature work item IDs to inspect (1–100)." },
    },
    ["ids"],
  ),
  defineTool("get_demo_digest", en.toolDemoDigest, {
    since: { type: "string", description: "Inclusive date in YYYY-MM-DD. Defaults to 14 days ago." },
    until: { type: "string", description: "Inclusive date in YYYY-MM-DD. Defaults to today." },
    repository: { type: "string" },
    targetBranch: { type: "string" },
  }),
  defineTool("get_sprint_risks", en.toolSprintRisks, {
    team: { type: "string", description: "Team name. Defaults to the current team." },
    sprint: { type: "string", description: "Sprint name/path, or current, previous, or next. Defaults to current." },
  }),
  defineTool("get_impediments", en.toolImpediments, {
    team: { type: "string", description: "Team name. Defaults to the current team." },
    sprint: { type: "string", description: "Sprint name/path, or current, previous, or next. Defaults to current." },
    ids: {
      type: "array",
      items: { type: "integer" },
      description: "Optional manual work-item IDs to include, even if they have no blocked marker (up to 80).",
    },
  }),
  defineTool("get_retro_facts", en.toolRetroFacts, {
    team: { type: "string", description: "Team name. Defaults to the current team." },
    sprint: { type: "string", description: "Sprint name/path, or current, previous, or next. Defaults to current." },
  }),
  defineTool("get_standup_brief", en.toolStandupBrief, {
    team: { type: "string", description: "Team name. Defaults to the current team." },
    sprint: { type: "string", description: "Sprint name/path, or current, previous, or next. Defaults to current." },
  }),
];
