// Studio: one-click actions on the open work item. Each starts a fresh chat with a prompt the tools understand,
// so the result arrives as the same cards the chat shows, and any change still waits for approval.
import { LANGUAGES, MessageKey, t } from "../../i18n";
import type { BuiltInSkillId } from "../../assistant/skills";
import type { LevelKind } from "../../lib/backlogLevels";
import { FeatureSettings, featureOn } from "../switchboard/features";

export type StudioOption = { value: string; label: string };

/** How the tiles are grouped on the panel, in this order. */
export const STUDIO_GROUPS = ["write", "check", "plan", "test"] as const;
export type StudioGroup = (typeof STUDIO_GROUPS)[number];
export const STUDIO_GROUP_LABELS: Record<StudioGroup, MessageKey> = {
  write: "studioGroupWrite",
  check: "studioGroupCheck",
  plan: "studioGroupPlan",
  test: "studioGroupTest",
};

/** Portfolio items (Epics, Features and any level above) and backlog items (stories, bugs): not tasks. */
const ABOVE_TASKS: LevelKind[] = ["portfolio", "requirement"];

export interface StudioAction {
  id: string;
  label: MessageKey;
  description: MessageKey;
  /** The prompt, with {option} replaced by the chosen option's value (when the action has options). */
  prompt: MessageKey;
  /** Which option list the tile shows: lenses, convert formats, diagram kinds, languages, or the child level's types. */
  options?: "lens" | "format" | "diagram" | "language" | "children" | "timeline";
  /** Added after the prompt with {type} set to the chosen option, for options that aren't part of the sentence itself. */
  optionSuffix?: MessageKey;
  group: StudioGroup;
  /** The backlog levels the tile fits; it shows on every item when left out, or when the item's level is unknown. */
  levels?: LevelKind[];
  /** The area the tile belongs to; the tile hides when the project turned that area off. */
  skill?: BuiltInSkillId;
  /**
   * A one-click action: this tool runs directly on the item, without the chat, and its card is the result. The tool
   * reads the data and asks the model once itself; the prompt is only what the chat shows if the person continues there.
   */
  pipeline?: string;
  /** A Settings > Features switch that also hides the tile when it is off. */
  toggle?: "realTime" | "deliveryTrack" | "taskTemplates" | "checklists";
  /** Only for bugs (the project's bug type): hidden on every other item. */
  bugOnly?: boolean;
  /**
   * Starts from a file the person picks: the tile opens the file picker and the Details box panel shows an upload card,
   * instead of running at once. It shows only on items known to be on one of its levels.
   */
  upload?: boolean;
}

/** Whether a tile shows: its area is on and, when it has one, its own feature switch too. */
export function actionOn(features: FeatureSettings | undefined, action: StudioAction): boolean {
  return featureOn(features, action.skill) && (!action.toggle || !features || features[action.toggle] !== false);
}

export const STUDIO_ACTIONS: StudioAction[] = [
  {
    id: "improve",
    label: "studioImprove",
    description: "studioImproveHint",
    prompt: "studioImprovePrompt",
    group: "write",
    pipeline: "improve_work_item",
  },
  {
    id: "criteria",
    label: "studioCriteria",
    description: "studioCriteriaHint",
    prompt: "studioCriteriaPrompt",
    group: "write",
    levels: ABOVE_TASKS,
  },
  {
    id: "convert",
    label: "studioConvert",
    description: "studioConvertHint",
    prompt: "studioConvertPrompt",
    options: "format",
    group: "write",
  },
  {
    id: "translate",
    label: "studioTranslate",
    description: "studioTranslateHint",
    prompt: "studioTranslatePrompt",
    options: "language",
    group: "write",
  },
  {
    id: "health",
    label: "studioHealth",
    description: "studioHealthHint",
    prompt: "studioHealthPrompt",
    options: "lens",
    skill: "backlog",
    group: "check",
  },
  {
    id: "quality",
    label: "studioQuality",
    description: "studioQualityHint",
    prompt: "studioQualityPrompt",
    skill: "backlog",
    group: "check",
    pipeline: "check_item_quality",
  },
  {
    id: "acceptanceEvidence",
    label: "studioAcceptance",
    description: "studioAcceptanceHint",
    prompt: "rolesAcceptancePrompt",
    skill: "product-owner",
    group: "check",
    levels: ABOVE_TASKS,
  },
  {
    id: "checklist",
    label: "studioChecklist",
    description: "studioChecklistHint",
    prompt: "studioChecklistPrompt",
    group: "check",
    pipeline: "check_checklist",
    toggle: "checklists",
  },
  {
    id: "analyze",
    label: "studioAnalyze",
    description: "studioAnalyzeHint",
    prompt: "studioAnalyzePrompt",
    skill: "backlog",
    group: "check",
    levels: ABOVE_TASKS,
    pipeline: "analyze_delivery",
  },
  {
    id: "impact",
    label: "studioImpact",
    description: "studioImpactHint",
    prompt: "studioImpactPrompt",
    skill: "backlog",
    group: "check",
    pipeline: "assess_change_impact",
  },
  {
    id: "breakdown",
    label: "studioBreakdown",
    description: "studioBreakdownHint",
    prompt: "studioBreakdownPrompt",
    options: "children",
    optionSuffix: "studioBreakdownType",
    group: "plan",
    levels: ABOVE_TASKS,
  },
  {
    id: "backlogDoc",
    label: "studioBacklogDoc",
    description: "studioBacklogDocHint",
    prompt: "backlogDocUnderPrompt",
    group: "plan",
    levels: ["portfolio"],
    skill: "intake",
    upload: true,
  },
  {
    id: "templates",
    label: "studioTemplates",
    description: "studioTemplatesHint",
    prompt: "studioTemplatesPrompt",
    group: "plan",
    levels: ABOVE_TASKS,
    pipeline: "apply_task_template",
    toggle: "taskTemplates",
  },
  {
    id: "diagram",
    label: "studioDiagram",
    description: "studioDiagramHint",
    prompt: "studioDiagramPrompt",
    options: "diagram",
    skill: "visualize",
    group: "plan",
  },
  {
    id: "timeline",
    label: "studioTimeline",
    description: "studioTimelineHint",
    prompt: "studioTimelinePrompt",
    options: "timeline",
    skill: "charts",
    group: "plan",
    levels: ["portfolio"],
  },
  {
    id: "wireframe",
    label: "studioWireframe",
    description: "studioWireframeHint",
    prompt: "studioWireframePrompt",
    skill: "visualize",
    group: "plan",
    levels: ABOVE_TASKS,
  },
  {
    id: "estimate",
    label: "studioEstimate",
    description: "studioEstimateHint",
    prompt: "studioEstimatePrompt",
    skill: "estimation",
    group: "plan",
    levels: ["requirement"],
    pipeline: "suggest_estimate",
  },
  {
    id: "find",
    label: "studioFind",
    description: "studioFindHint",
    prompt: "studioFindPrompt",
    skill: "code",
    group: "plan",
    levels: ["task"],
    pipeline: "find_implementation",
  },
  {
    id: "inspectBug",
    label: "studioInspectBug",
    description: "studioInspectBugHint",
    prompt: "studioInspectBugPrompt",
    skill: "code",
    group: "check",
    bugOnly: true,
    pipeline: "inspect_bug",
  },
  {
    id: "codeImpact",
    label: "studioCodeImpact",
    description: "studioCodeImpactHint",
    prompt: "studioCodeImpactPrompt",
    skill: "code",
    group: "plan",
    levels: ABOVE_TASKS,
    pipeline: "find_implementation",
  },
  {
    // Writes code only through the chat's commit_changes and create_pull_request, each behind its approval card.
    id: "implement",
    label: "implTitle",
    description: "implHint",
    prompt: "implPrompt",
    skill: "code",
    group: "plan",
    levels: ["requirement", "task"],
  },
  {
    id: "tests",
    label: "studioTests",
    description: "studioTestsHint",
    prompt: "studioTestsPrompt",
    skill: "tests",
    group: "test",
    levels: ABOVE_TASKS,
    pipeline: "check_test_coverage",
  },
  {
    id: "testExecution",
    label: "texTitle",
    description: "texStudioHint",
    prompt: "texStudioPrompt",
    pipeline: "get_test_execution",
    skill: "tests",
    group: "test",
    levels: ABOVE_TASKS,
  },
  {
    id: "realTime",
    label: "rtimeTitle",
    description: "rtimeStudioHint",
    prompt: "rtimeStudioPrompt",
    pipeline: "get_real_time",
    skill: "backlog",
    toggle: "realTime",
    group: "check",
    levels: ABOVE_TASKS,
  },
  {
    id: "delivery",
    label: "dlvTitle",
    description: "dlvHint",
    prompt: "dlvPrompt",
    pipeline: "get_delivery",
    group: "check",
  },
  {
    id: "catchUp",
    label: "catchTitle",
    description: "catchHint",
    prompt: "catchPrompt",
    pipeline: "catch_me_up",
    toggle: "deliveryTrack",
    group: "check",
  },
  {
    id: "runTests",
    label: "trunTitle",
    description: "trunStudioHint",
    prompt: "trunStudioPrompt",
    pipeline: "run_tests",
    skill: "tests",
    group: "test",
    levels: ABOVE_TASKS,
  },
  {
    id: "testReport",
    label: "trepTitle",
    description: "trepStudioHint",
    prompt: "trepStudioPrompt",
    pipeline: "create_test_report",
    skill: "tests",
    group: "test",
    levels: ABOVE_TASKS,
  },
  {
    id: "layeredTests",
    label: "rolesQuality",
    description: "studioTestsHint",
    prompt: "rolesLayeredPrompt",
    skill: "tests",
    group: "test",
    levels: ABOVE_TASKS,
  },
];

/** The tiles for an item on `level`, in group order; all tiles when the level is unknown. Bug-only tiles need `bug`. */
export function actionsForLevel(actions: StudioAction[], level: LevelKind | undefined, bug = false): StudioAction[] {
  return STUDIO_GROUPS.flatMap((group) =>
    actions.filter(
      (action) =>
        action.group === group &&
        (!action.bugOnly || bug) &&
        (action.upload ? !!level && !!action.levels?.includes(level) : !level || !action.levels || action.levels.includes(level)),
    ),
  );
}

/** Whether a work item type is the project's bug type (Bug, or Issue in the Basic process); "Bug" when it isn't known. */
export function isBugType(type: string | undefined, bugType?: string): boolean {
  const name = (type || "").trim().toLowerCase();
  return !!name && name === (bugType || "Bug").trim().toLowerCase();
}

/** Which button set the box shows: the bug set for bugs, otherwise the item's backlog level. */
export function boxKind(level: LevelKind | undefined, type: string | undefined, bugType?: string): keyof typeof BOX_ACTIONS | undefined {
  return isBugType(type, bugType) ? "bug" : level;
}

export const CONVERT_FORMATS: StudioOption[] = [
  { value: "a user story with title, description, and Given/When/Then acceptance criteria", label: "User story" },
  { value: "a use case with summary, actors, preconditions, main flow, alternate flows, and postconditions", label: "Use case" },
  { value: "Gherkin scenarios (Feature, Scenario, Given/When/Then) including edge cases", label: "Gherkin" },
  { value: "a one-paragraph plain-language summary for stakeholders", label: "Stakeholder summary" },
];

export const DIAGRAM_OPTIONS: StudioOption[] = [
  { value: "flowchart of the process or user flow", label: "Flowchart" },
  { value: "sequence diagram of the interactions between systems", label: "Sequence" },
  { value: "state diagram of the lifecycle", label: "State" },
  { value: "ER diagram of the data involved", label: "Data (ER)" },
  { value: "user journey", label: "User journey" },
];

/** How the Timeline tile groups its rows: the get_timeline groupBy values a person picks from. */
export const TIMELINE_GROUPS: { value: string; label: MessageKey }[] = [
  { value: "assignee", label: "studioTimelineByPerson" },
  { value: "iteration", label: "studioTimelineBySprint" },
  { value: "hierarchy", label: "studioTimelineByParent" },
];

/** Fills {option} and {id} into a prompt. */
export function studioPrompt(template: string, id: number, option?: string): string {
  return template.replace(/\{id\}/g, String(id)).replace(/\{option\}/g, option || "");
}

/** What the option lists are built from; lenses and child types depend on the project. */
export interface StudioChoices {
  lenses: { id: string; name: string }[];
  childTypes: string[];
}

export function actionOptions(action: StudioAction, choices: StudioChoices): StudioOption[] {
  switch (action.options) {
    case "lens":
      return choices.lenses.map((lens) => ({ value: lens.id, label: lens.name }));
    case "format":
      return CONVERT_FORMATS;
    case "diagram":
      return DIAGRAM_OPTIONS;
    case "language":
      return LANGUAGES.map((language) => ({ value: language.englishName, label: language.name }));
    case "children":
      return choices.childTypes.map((type) => ({ value: type, label: type }));
    case "timeline":
      return TIMELINE_GROUPS.map((group) => ({ value: group.value, label: t(group.label) }));
    default:
      return [];
  }
}

/** The prompt and chat title of an action on item `id`, with the picked option or the first one. */
export function studioRequest(
  action: StudioAction,
  id: number,
  choices: StudioChoices,
  picked?: string,
): { prompt: string; title: string } {
  const options = actionOptions(action, choices);
  const chosen = options.find((option) => option.value === picked) || options[0];
  const title = `${t(action.label)}${chosen ? ` · ${chosen.label}` : ""} · #${id}`;
  const prompt = studioPrompt(t(action.prompt), id, chosen?.value);
  return { prompt: action.optionSuffix && chosen ? `${prompt} ${t(action.optionSuffix, { type: chosen.value })}` : prompt, title };
}

/** The one-click buttons of the Details box for each level, most useful first. */
export const BOX_ACTIONS: Record<LevelKind | "bug" | "unknown", string[]> = {
  portfolio: ["quality", "analyze", "delivery", "breakdown", "backlogDoc"],
  requirement: ["quality", "delivery", "codeImpact", "estimate", "templates"],
  task: ["improve", "find", "delivery", "impact"],
  /** Delivery shows the fix status: where the fix's pull requests, builds and environments went. */
  bug: ["inspectBug", "delivery", "tests", "improve", "templates"],
  unknown: ["delivery", "improve", "criteria", "quality"],
};

/** The buttons for an item on `level`, leaving out actions whose area an admin turned off. */
export function boxActions(level: keyof typeof BOX_ACTIONS, features: FeatureSettings): StudioAction[] {
  if (!features.studio) return [];
  return BOX_ACTIONS[level]
    .map((id) => STUDIO_ACTIONS.find((action) => action.id === id))
    .filter((action): action is StudioAction => !!action && actionOn(features, action));
}

/** The other actions that fit an item on `level`, for the box's More list: every tile the Studio tab would show for it. */
export function moreBoxActions(level: keyof typeof BOX_ACTIONS, features: FeatureSettings): StudioAction[] {
  if (!features.studio) return [];
  // A bug's own Inspect bug replaces the code search tiles meant for stories and tasks.
  const shown = new Set([...BOX_ACTIONS[level], ...(level === "bug" ? ["codeImpact", "find"] : [])]);
  const onLevel = level === "unknown" ? undefined : level === "bug" ? "requirement" : level;
  return actionsForLevel(STUDIO_ACTIONS, onLevel, level === "bug").filter((action) => !shown.has(action.id) && actionOn(features, action));
}
