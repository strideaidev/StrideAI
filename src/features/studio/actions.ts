// Studio: one-click actions on the open work item. Each starts a fresh chat with a prompt the tools understand,
// so the result arrives as the same cards the chat shows, and any change still waits for approval.
import type { MessageKey } from "../../i18n";
import type { BuiltInSkillId } from "../../assistant/skills";
import type { LevelKind } from "../../lib/backlogLevels";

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
  options?: "lens" | "format" | "diagram" | "language" | "children";
  /** Added after the prompt with {type} set to the chosen option, for options that aren't part of the sentence itself. */
  optionSuffix?: MessageKey;
  group: StudioGroup;
  /** The backlog levels the tile fits; it shows on every item when left out, or when the item's level is unknown. */
  levels?: LevelKind[];
  /** The area the tile belongs to; the tile hides when the project turned that area off. */
  skill?: BuiltInSkillId;
}

export const STUDIO_ACTIONS: StudioAction[] = [
  { id: "improve", label: "studioImprove", description: "studioImproveHint", prompt: "studioImprovePrompt", group: "write" },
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
    id: "acceptanceEvidence",
    label: "studioAcceptance",
    description: "studioAcceptanceHint",
    prompt: "rolesAcceptancePrompt",
    skill: "product-owner",
    group: "check",
    levels: ABOVE_TASKS,
  },
  { id: "impact", label: "studioImpact", description: "studioImpactHint", prompt: "studioImpactPrompt", skill: "backlog", group: "check" },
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
    id: "diagram",
    label: "studioDiagram",
    description: "studioDiagramHint",
    prompt: "studioDiagramPrompt",
    options: "diagram",
    skill: "visualize",
    group: "plan",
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
    id: "tests",
    label: "studioTests",
    description: "studioTestsHint",
    prompt: "studioTestsPrompt",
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

/** The tiles for an item on `level`, in group order; all tiles when the level is unknown. */
export function actionsForLevel(actions: StudioAction[], level: LevelKind | undefined): StudioAction[] {
  return STUDIO_GROUPS.flatMap((group) =>
    actions.filter((action) => action.group === group && (!level || !action.levels || action.levels.includes(level))),
  );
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

/** Fills {option} and {id} into a prompt. */
export function studioPrompt(template: string, id: number, option?: string): string {
  return template.replace(/\{id\}/g, String(id)).replace(/\{option\}/g, option || "");
}
