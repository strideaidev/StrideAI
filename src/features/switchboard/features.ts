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
  /** Quick sums: totals of the selected work items from the context menu. A newer feature, so off until turned on. */
  quickSums: boolean;
  /** Task templates: saved sets of child items, applied from the box and Studio. A newer feature, so off until turned on. */
  taskTemplates: boolean;
  /** Sprint goals: the Goal tab of a sprint, the line in the box, the widget and the AI draft. A newer feature, so off until turned on. */
  sprintGoals: boolean;
  /** The hour the working day starts and ends for Real time, in each person's own time zone (0 to 24). */
  workStart: number;
  workEnd: number;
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
  quickSums: false,
  taskTemplates: false,
  sprintGoals: false,
  workStart: 9,
  workEnd: 17,
};

/** Working hours an administrator set, or 9 to 17 when they are missing or don't make a day. */
export function workHours(value: { workStart?: unknown; workEnd?: unknown }): { workStart: number; workEnd: number } {
  const start = Number(value.workStart);
  const end = Number(value.workEnd);
  return Number.isInteger(start) && Number.isInteger(end) && start >= 0 && end <= 24 && end > start
    ? { workStart: start, workEnd: end }
    : { workStart: DEFAULT_FEATURES.workStart, workEnd: DEFAULT_FEATURES.workEnd };
}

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
    quickSums: source.quickSums === true,
    taskTemplates: source.taskTemplates === true,
    sprintGoals: source.sprintGoals === true,
    ...workHours(source),
  };
}

export function featureOn(features: FeatureSettings | undefined, skill: BuiltInSkillId | undefined): boolean {
  return !skill || !features || !features.off.includes(skill);
}

type Switch = { [K in keyof FeatureSettings]: FeatureSettings[K] extends boolean ? K : never }[keyof FeatureSettings];

/** Chat tools that a Features switch turns off as well as their skill. A new switchable feature adds its tools here. */
export const TOOL_SWITCHES: Readonly<Record<string, Switch>> = {
  get_capacity_overview: "capacity",
  get_real_time: "realTime",
  get_maturity: "maturity",
  catch_me_up: "deliveryTrack",
  get_delivery: "deliveryTrack",
  get_test_execution: "testTracker",
  apply_task_template: "taskTemplates",
  draft_sprint_goal: "sprintGoals",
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
