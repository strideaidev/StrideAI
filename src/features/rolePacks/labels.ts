import type { MessageKey } from "../../i18n";
import type { RoleFeatureId } from "./report";

export const ROLE_LABELS: Record<RoleFeatureId, MessageKey> = {
  "qa-quality": "rolesQuality",
  "qa-insights": "rolesQualityInsights",
  "product-owner": "rolesPo",
  "scrum-master": "rolesSm",
  manager: "rolesManager",
  rte: "rolesRte",
  "pipeline-quality": "rolesPipeline",
};
