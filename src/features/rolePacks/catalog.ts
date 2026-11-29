import type { BuiltInSkillId } from "../../assistant/skills";
import type { RoleFeatureId } from "./report";

export interface RoleFeature {
  id: RoleFeatureId;
  skill: BuiltInSkillId;
  tool: string;
}

export const ROLE_FEATURES: readonly RoleFeature[] = [
  { id: "qa-quality", skill: "tests", tool: "get_test_pool" },
  { id: "qa-insights", skill: "tests", tool: "get_quality_insights" },
  { id: "product-owner", skill: "backlog", tool: "get_release_readiness" },
  { id: "scrum-master", skill: "sprints", tool: "get_sprint_risks" },
  { id: "manager", skill: "charts", tool: "get_delivery_outlook" },
  { id: "rte", skill: "safe", tool: "get_pi_readiness" },
  { id: "pipeline-quality", skill: "pipelines", tool: "get_quality_digest" },
];

export function roleFeature(id: string): RoleFeature | undefined {
  return ROLE_FEATURES.find((feature) => feature.id === id);
}
