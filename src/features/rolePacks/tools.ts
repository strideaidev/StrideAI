import { QUALITY_TOOL_FEATURES } from "../quality/definitions";
import { DELIVERY_TOOL_FEATURES } from "../delivery/definitions";
import { PORTFOLIO_TOOL_FEATURES } from "../portfolio/definitions";
import type { RoleFeatureId } from "./report";

export const ROLE_TOOL_FEATURES: Readonly<Record<string, RoleFeatureId>> = {
  ...QUALITY_TOOL_FEATURES,
  ...DELIVERY_TOOL_FEATURES,
  ...PORTFOLIO_TOOL_FEATURES,
};
