// Studio: one-click actions on the open work item. Each starts a fresh chat with a prompt the tools understand,
// so the result arrives as the same cards the chat shows, and any change still waits for approval.
import type { MessageKey } from "../../i18n";
import type { BuiltInSkillId } from "../../assistant/skills";

export type StudioOption = { value: string; label: string };

export interface StudioAction {
  id: string;
  label: MessageKey;
  description: MessageKey;
  /** The prompt, with {option} replaced by the chosen option's value (when the action has options). */
  prompt: MessageKey;
  /** Which option list the tile shows: lenses from the project, convert formats, diagram kinds, or languages. */
  options?: "lens" | "format" | "diagram" | "language";
  /** The area the tile belongs to; the tile hides when the project turned that area off. */
  skill?: BuiltInSkillId;
}

export const STUDIO_ACTIONS: StudioAction[] = [
  { id: "health", label: "studioHealth", description: "studioHealthHint", prompt: "studioHealthPrompt", options: "lens", skill: "backlog" },
  { id: "improve", label: "studioImprove", description: "studioImproveHint", prompt: "studioImprovePrompt" },
  { id: "criteria", label: "studioCriteria", description: "studioCriteriaHint", prompt: "studioCriteriaPrompt" },
  { id: "convert", label: "studioConvert", description: "studioConvertHint", prompt: "studioConvertPrompt", options: "format" },
  { id: "tests", label: "studioTests", description: "studioTestsHint", prompt: "studioTestsPrompt", skill: "tests" },
  { id: "layeredTests", label: "rolesQuality", description: "studioTestsHint", prompt: "rolesLayeredPrompt", skill: "tests" },
  {
    id: "acceptanceEvidence",
    label: "studioAcceptance",
    description: "studioAcceptanceHint",
    prompt: "rolesAcceptancePrompt",
    skill: "product-owner",
  },
  { id: "breakdown", label: "studioBreakdown", description: "studioBreakdownHint", prompt: "studioBreakdownPrompt" },
  {
    id: "diagram",
    label: "studioDiagram",
    description: "studioDiagramHint",
    prompt: "studioDiagramPrompt",
    options: "diagram",
    skill: "visualize",
  },
  { id: "wireframe", label: "studioWireframe", description: "studioWireframeHint", prompt: "studioWireframePrompt", skill: "visualize" },
  { id: "impact", label: "studioImpact", description: "studioImpactHint", prompt: "studioImpactPrompt", skill: "backlog" },
  { id: "translate", label: "studioTranslate", description: "studioTranslateHint", prompt: "studioTranslatePrompt", options: "language" },
];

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
