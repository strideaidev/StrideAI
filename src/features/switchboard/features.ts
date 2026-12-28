// Features switchboard: administrators turn whole areas of StrideAI off for a project. An area is a built-in skill, so
// turning one off removes its tools, guidance, Studio and Workbench tiles, Explore entries, and cards in one place.
import { BUILT_IN_SKILL_IDS, BuiltInSkillId } from "../../assistant/skillIds";
import { FEATURE_DEFAULTS, newerOn } from "../../lib/featureDefaults";

export { FEATURE_DEFAULTS, NEWER_SWITCHES, newerOn } from "../../lib/featureDefaults";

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
  /** Quick sums: totals of the selected work items from the context menu. On unless turned off. */
  quickSums: boolean;
  /** Task templates: saved sets of child items, applied from the box and Studio. On unless turned off. */
  taskTemplates: boolean;
  /** Sprint goals: the Goal tab of a sprint, the line in the box, the widget and the AI draft. On unless turned off. */
  sprintGoals: boolean;
  /** Checklists: Definition of Ready and Done and checklists in the box, and the AI check. On unless turned off. */
  checklists: boolean;
  /** Similar items and the parent's summary in the box. On unless turned off. */
  related: boolean;
  /** Add to dashboard and the Sprint review dashboard. They only add to team dashboards. On unless turned off. */
  dashboards: boolean;
  /** Notify me: email alerts each person sets up for themselves. On unless turned off. */
  alerts: boolean;
  /** Tag clean-up: the Tags page, which merges and renames tags on items after the person confirms. On unless turned off. */
  tagCleanup: boolean;
  /** Print cards: wall board cards for the selected items, from the context menu. On unless turned off. */
  printCards: boolean;
  /**
   * Which defaults the saved switches were chosen under. 2 since 0.98.0, when the newer features became on by default:
   * before that a saved false only meant nobody had turned the feature on yet, so it does not count as turned off.
   */
  defaults?: number;
  /** The hour the working day starts and ends for Real time, in each person's own time zone (0 to 24). */
  workStart: number;
  workEnd: number;
}

export const DEFAULT_FEATURES: FeatureSettings = {
  off: [],
  defaults: FEATURE_DEFAULTS,
  studio: true,
  workbench: true,
  desk: true,
  detailsBox: true,
  testTracker: true,
  capacity: true,
  realTime: true,
  maturity: true,
  deliveryTrack: true,
  quickSums: true,
  taskTemplates: true,
  sprintGoals: true,
  checklists: true,
  related: true,
  dashboards: true,
  alerts: true,
  tagCleanup: true,
  printCards: true,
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
    defaults: FEATURE_DEFAULTS,
    studio: source.studio !== false,
    workbench: source.workbench !== false,
    desk: source.desk !== false,
    detailsBox: source.detailsBox !== false,
    testTracker: source.testTracker !== false,
    capacity: source.capacity !== false,
    realTime: source.realTime !== false,
    maturity: source.maturity !== false,
    deliveryTrack: source.deliveryTrack !== false,
    quickSums: newerOn(source, "quickSums"),
    taskTemplates: newerOn(source, "taskTemplates"),
    sprintGoals: newerOn(source, "sprintGoals"),
    checklists: newerOn(source, "checklists"),
    related: newerOn(source, "related"),
    dashboards: newerOn(source, "dashboards"),
    alerts: newerOn(source, "alerts"),
    tagCleanup: newerOn(source, "tagCleanup"),
    printCards: newerOn(source, "printCards"),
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
  check_checklist: "checklists",
  add_to_dashboard: "dashboards",
  create_alert: "alerts",
  list_alerts: "alerts",
};
