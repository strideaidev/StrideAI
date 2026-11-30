// Features switchboard: administrators turn whole areas of StrideAI off for a project. An area is a built-in skill, so
// turning one off removes its tools, guidance, Studio and Workbench tiles, Explore entries, and cards in one place.
import { BUILT_IN_SKILL_IDS, BuiltInSkillId, skillTurningOff } from "../../assistant/skills";

export interface FeatureSettings {
  /** Built-in skills that are off for this project. */
  off: BuiltInSkillId[];
  /** The one-click tiles on a work item. */
  studio: boolean;
  /** The sprint / query / IDs strip in the hub. */
  workbench: boolean;
  /** Teammate duties that run in the browser while StrideAI is open. */
  desk: boolean;
  /** The StrideAI box on the Details tab of a work item: rollup and a few one-click buttons. Read-only, so on unless turned off. */
  detailsBox: boolean;
  /** Test execution in the Details box, its side panel and the dashboard widget. Read-only, so on unless turned off. */
  testTracker: boolean;
  /** The capacity overview: the Capacity page, the Capacity widget and the chat tool. Read-only, so on unless turned off. */
  capacity: boolean;
  /** Real time: working hours per phase from state changes, pull requests and builds. Read-only, so on unless turned off. */
  realTime: boolean;
  /** The maturity score: the Maturity page and the chat tool. Read-only, so on unless turned off. */
  maturity: boolean;
  /** The delivery track in the StrideAI box and Catch me up. Read-only, so on unless turned off. */
  deliveryTrack: boolean;
}

export const DEFAULT_FEATURES: FeatureSettings = {
  off: [],
  studio: true,
  workbench: true,
  desk: true,
  detailsBox: true,
  testTracker: true,
  capacity: true,
  realTime: true,
  maturity: true,
  deliveryTrack: true,
};

export function normalizeFeatures(value: unknown): FeatureSettings {
  const source = (value && typeof value === "object" ? value : {}) as Partial<FeatureSettings>;
  const off = (Array.isArray(source.off) ? source.off : []).filter((id): id is BuiltInSkillId =>
    (BUILT_IN_SKILL_IDS as readonly string[]).includes(String(id)),
  );
  return {
    off: [...new Set(off)],
    studio: source.studio !== false,
    workbench: source.workbench !== false,
    desk: source.desk !== false,
    detailsBox: source.detailsBox !== false,
    testTracker: source.testTracker !== false,
    capacity: source.capacity !== false,
    realTime: source.realTime !== false,
    maturity: source.maturity !== false,
    deliveryTrack: source.deliveryTrack !== false,
  };
}

export function featureOn(features: FeatureSettings | undefined, skill: BuiltInSkillId | undefined): boolean {
  return !skill || !features || !features.off.includes(skill);
}

type Switch = Exclude<keyof FeatureSettings, "off">;

/** Chat tools that a Features switch turns off as well as their skill. A new switchable feature adds its tools here. */
export const TOOL_SWITCHES: Readonly<Record<string, Switch>> = {
  get_capacity_overview: "capacity",
  get_real_time: "realTime",
  get_maturity: "maturity",
  catch_me_up: "deliveryTrack",
  get_delivery: "deliveryTrack",
  get_test_execution: "testTracker",
};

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
