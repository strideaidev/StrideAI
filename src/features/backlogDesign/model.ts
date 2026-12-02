// Backlog design: from one document, a delivery-ready backlog (Epics, Features, Stories, Tasks, Bugs, Test Cases) that
// a person reviews in the designer before anything is created. These are the shapes every part shares.

/** What an item is for, whatever the process calls its type (User Story, Product Backlog Item, Requirement, Issue). */
export type Role = "epic" | "feature" | "story" | "task" | "bug" | "testCase";
export const ROLES: readonly Role[] = ["epic", "feature", "story", "task", "bug", "testCase"];

/** Where a field's value came from; the designer shows it as a badge so nothing filled by AI passes unnoticed. */
export type FieldSource =
  | "document" // written from the document
  | "remembered" // the list value this person's team used last time for this type
  | "ai" // chosen by the model from the field's allowed values or the item itself
  | "guess" // the document says nothing about it: the model's best inference, marked for review
  | "estimate" // a number the model estimated (points, hours, value)
  | "default" // the process default
  | "team" // the team's default area
  | "sprint" // the suggested sprint
  | "you"; // the person changed it in the designer

export type FieldValue = { value: string | number | boolean; source: FieldSource };

/** One Gherkin scenario; the steps are stored without keywords so they can be shown in any language. */
export interface Scenario {
  title: string;
  given: string[];
  when: string[];
  then: string[];
}

export type FlagKind =
  | "unverified" // its quote isn't in the document
  | "copied" // the text is mostly copied from the document instead of written for its level
  | "lowFit" // the document only weakly supports it
  | "tooBig" // a story bigger than a sprint should hold
  | "noCriteria" // a story or bug with no acceptance criteria
  | "needsPerson" // a person field nobody chose yet
  | "needsChoice" // a list field the model couldn't match to an allowed value
  | "aiGuess" // a field filled without support in the document
  | "duplicate" // looks like an existing work item
  | "wrongLevel" // its parent isn't a level above it
  | "rules"; // Azure DevOps' rules refused it in the pre-check

export interface Flag {
  kind: FlagKind;
  /** The field or detail the flag is about, such as a field reference name or the existing item's ID. */
  detail?: string;
}

export interface DesignItem {
  /** Stable within the draft; also the item's key in the source record after it is created. */
  ref: string;
  role: Role;
  /** The process's work item type for the role. */
  type: string;
  title: string;
  parentRef?: string;
  /** Markdown. */
  description: string;
  /** Stories and bugs: behaviour as Given / When / Then. */
  scenarios: Scenario[];
  /** Measurable criteria that aren't behaviour (non-functional needs, feature outcomes), one per line. */
  checklist: string[];
  /** Bugs: steps to reproduce, Markdown. */
  reproSteps?: string;
  /** Test cases: the steps written from their scenario. */
  steps?: { action: string; expected: string }[];
  /** Test cases: the story or bug they test. */
  testsRef?: string;
  /** Stories: the stories that must be done first. */
  dependsOn: string[];
  /** Stories: story points; tasks: hours. */
  points?: number;
  hours?: number;
  /** Suggested sprint (iteration path). */
  sprint?: string;
  /** Other fields by reference name. */
  fields: Record<string, FieldValue>;
  /** The sentence in the document the item comes from, quoted exactly. */
  evidence: string;
  /** 0 to 100: how directly the document supports the item. */
  fit: number;
  /** The document section (heading) it comes from, for re-import and traceability. */
  section?: string;
  include: boolean;
  flags: Flag[];
  /** Created earlier from this document: updated instead of created again. */
  existingId?: number;
  /** Set once created (or updated) from the designer. */
  createdId?: number;
  /** A design under an existing Epic or Feature: top items hang off it. */
  existingParentId?: number;
  /** Re-import of a document created before: whether this item's section changed since. */
  reimport?: "unchanged" | "changed";
}

/** A field of a work item type as the designer fills it. */
export type FieldKind =
  | "core" // title, description, criteria, steps, points, hours: written by the design itself
  | "system" // set by Azure DevOps or by the board: never sent
  | "lifecycle" // filled while the item is delivered (closed date, resolved reason): not expected now
  | "identity"
  | "area"
  | "iteration"
  | "tags"
  | "pick"
  | "number"
  | "text"
  | "html"
  | "boolean"
  | "date";

export interface FieldSpec {
  ref: string;
  name: string;
  kind: FieldKind;
  required: boolean;
  allowed?: string[];
  help?: string;
  defaultValue?: unknown;
}

export interface DraftSource {
  name: string;
  /** Hash of the document text: the same file again is recognised. */
  fingerprint: string;
  /** Hash per section heading: a new version shows which sections changed. */
  sections: Record<string, string>;
  chars: number;
}

export interface DraftTeam {
  id: string;
  name: string;
}

export interface Draft {
  id: string;
  projectId: string;
  createdAt: string;
  updatedAt: string;
  source: DraftSource;
  /** English name of the language the items are written in. */
  language: string;
  /** Gherkin keyword language code ("en" unless the person picks another). */
  keywords: string;
  team?: DraftTeam;
  areaPath?: string;
  /** The process's type for each role; a missing role isn't used in this project. */
  roles: Partial<Record<Role, string>>;
  /** The fields of each type used, by type name. */
  fieldsByType: Record<string, FieldSpec[]>;
  /** Fields the project chose to leave empty in every draft (Skip for this project), by type. */
  skipped: Record<string, string[]>;
  items: DesignItem[];
  /** Questions the document leaves open, for the person. */
  openQuestions: string[];
  /** Notes about the run: parts read, pages without text, levels missing. */
  notes: string[];
  /** Model calls the design used. */
  calls: number;
  /** The team's average completed points per sprint, when known. */
  velocity?: number;
  /** The field that holds story points for the story type, when it has one. */
  pointsField?: string;
  /** The team's coming sprints, for the sequence view. */
  sprints?: { path: string; name: string; start?: string; finish?: string }[];
  /** A design under this existing Epic or Feature. */
  underId?: number;
  /** The team's bug setting: bugs with requirements, with tasks, or not on backlogs. */
  bugsBehavior?: "asRequirements" | "asTasks" | "off";
}

/** Items in tree order: each parent followed by its children, test cases after the item they test. */
export function treeOrder(items: DesignItem[]): { item: DesignItem; depth: number }[] {
  const byRef = new Map(items.map((item) => [item.ref, item]));
  const parentOf = (item: DesignItem) => {
    const ref = item.role === "testCase" ? item.testsRef : item.parentRef;
    return ref && byRef.has(ref) && ref !== item.ref ? ref : undefined;
  };
  const children = new Map<string | undefined, DesignItem[]>();
  for (const item of items) {
    const parent = parentOf(item);
    children.set(parent, [...(children.get(parent) || []), item]);
  }
  // Test cases after the other children, so a story's tasks come first.
  for (const list of children.values()) list.sort((a, b) => Number(a.role === "testCase") - Number(b.role === "testCase"));
  const out: { item: DesignItem; depth: number }[] = [];
  const seen = new Set<string>();
  const visit = (parent: string | undefined, depth: number) => {
    for (const item of children.get(parent) || []) {
      if (seen.has(item.ref)) continue;
      seen.add(item.ref);
      out.push({ item, depth });
      visit(item.ref, depth + 1);
    }
  };
  visit(undefined, 0);
  for (const item of items) if (!seen.has(item.ref)) out.push({ item, depth: 0 });
  return out;
}

/** The refs under an item (its children, their children, and test cases of any of them). */
export function descendants(items: DesignItem[], ref: string): Set<string> {
  const out = new Set<string>();
  let frontier = [ref];
  while (frontier.length) {
    const next: string[] = [];
    for (const item of items) {
      const parent = item.role === "testCase" ? item.testsRef : item.parentRef;
      if (parent && frontier.includes(parent) && !out.has(item.ref) && item.ref !== ref) {
        out.add(item.ref);
        next.push(item.ref);
      }
    }
    frontier = next;
  }
  return out;
}

/** A short, stable hash (djb2) as text, for fingerprints and section versions. */
export function hashText(value: string): string {
  let hash = 5381;
  for (let index = 0; index < value.length; index++) hash = ((hash << 5) + hash + value.charCodeAt(index)) | 0;
  return `${value.length.toString(36)}-${(hash >>> 0).toString(36)}`;
}

/** Lower-case words of a text, for similarity checks across scripts. */
export function words(value: string): string[] {
  return (value.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).filter((word) => word.length > 1 || /\p{Script=Han}/u.test(word));
}

/** How alike two titles are: shared words over all words (0 to 1). */
export function similarity(a: string, b: string): number {
  const left = new Set(words(a));
  const right = new Set(words(b));
  if (!left.size || !right.size) return 0;
  let shared = 0;
  for (const word of left) if (right.has(word)) shared++;
  return shared / (left.size + right.size - shared);
}
