import { skillTurningOff } from "../../assistant/skills";
import { FeatureSettings, TOOL_SWITCHES } from "./features";

/**
 * Why a tool can't run in this project, or undefined when it can. Every way of running a tool (chat, pinned results,
 * widgets, Boards, role reports, one-click actions) goes through executeTool, which checks this, so a switch can't be
 * missed by one of them.
 */
export function toolSwitchedOff(features: FeatureSettings | undefined, tool: string): string | undefined {
  if (!features) return undefined;
  const skill = skillTurningOff(tool, features.off);
  const toggle = TOOL_SWITCHES[tool];
  return skill || (toggle && features[toggle] === false) ? `${tool} is turned off for this project in Settings > Features.` : undefined;
}
