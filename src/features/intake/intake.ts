// Intake turns notes, documents, and conversations into a reviewed hierarchy of work items.
// The model asks before it drafts, drafts with a fit score per item, and the person edits the draft before anything is created.

export const MAX_QUESTIONS = 6;
export const MAX_DRAFT_ITEMS = 60;
const MAX_DEPTH = 4;

export interface IntakeQuestion {
  id: string;
  question: string;
  /** Short answers to pick from; free text is always possible. */
  options: string[];
  /** What the model will assume when the question is skipped. */
  assumption: string;
}

export interface IntakeSource {
  kind: "text" | "document" | "wiki" | "workitem" | "conversation";
  label: string;
  url?: string;
}

export interface DraftItem {
  ref: string;
  type: string;
  title: string;
  parentRef?: string;
  /** Existing work item to put the item under. */
  parentId?: number;
  description: string;
  acceptanceCriteria?: string;
  /** 0 to 100: how well the source supports this item. */
  fit: number;
  /** The sentence or fact in the source the item comes from. */
  evidence: string;
  /** Other fields the model filled, by reference name. */
  fields: Record<string, unknown>;
  /** Set when the type isn't one of the project's. */
  unknownType?: boolean;
  /** Set when the evidence isn't found in the attached files: the model may have invented it, or been told to by the file. */
  unverified?: boolean;
}

/** Highest fit an item keeps when its evidence isn't in the source. */
export const UNVERIFIED_FIT = 30;

/**
 * Checks each item's evidence against the attached files' text. An item whose quote isn't there is marked unverified and
 * its fit capped, so the board shows it and leaves it unselected.
 */
export function checkEvidence(
  items: DraftItem[],
  sources: readonly string[],
  inSource: (evidence: string, source: string) => boolean,
): number {
  if (!sources.length) return 0;
  const all = sources.join("\n\n");
  let missing = 0;
  for (const item of items) {
    if (item.evidence && inSource(item.evidence, all)) continue;
    item.unverified = true;
    item.fit = Math.min(item.fit, UNVERIFIED_FIT);
    missing++;
  }
  return missing;
}

export interface DraftIssue {
  ref: string;
  message: string;
}

export function cleanQuestions(raw: unknown): { questions: IntakeQuestion[]; issues: string[] } {
  const issues: string[] = [];
  const questions: IntakeQuestion[] = [];
  const seen = new Set<string>();
  for (const [index, entry] of (Array.isArray(raw) ? raw : []).entries()) {
    if (!entry || typeof entry !== "object") continue;
    const source = entry as Partial<IntakeQuestion>;
    const question = String(source.question || "")
      .trim()
      .slice(0, 300);
    if (!question) continue;
    let id =
      String(source.id || "")
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, "-")
        .replace(/^-+|-+$/g, "") || `q${index + 1}`;
    let n = 2;
    while (seen.has(id)) id = `${id}-${n++}`;
    seen.add(id);
    questions.push({
      id,
      question,
      options: (Array.isArray(source.options) ? source.options : [])
        .map((option) => String(option).trim().slice(0, 80))
        .filter(Boolean)
        .slice(0, 6),
      assumption: String(source.assumption || "")
        .trim()
        .slice(0, 300),
    });
    if (questions.length >= MAX_QUESTIONS) {
      issues.push(`Only the first ${MAX_QUESTIONS} questions are asked.`);
      break;
    }
  }
  return { questions, issues };
}

export function cleanSource(raw: unknown): IntakeSource {
  const source = (raw && typeof raw === "object" ? raw : {}) as Partial<IntakeSource>;
  const kinds: IntakeSource["kind"][] = ["text", "document", "wiki", "workitem", "conversation"];
  const kind = kinds.includes(source.kind as IntakeSource["kind"]) ? (source.kind as IntakeSource["kind"]) : "conversation";
  const url = typeof source.url === "string" && /^https:\/\//i.test(source.url) ? source.url.slice(0, 500) : undefined;
  return {
    kind,
    label: String(source.label || "")
      .trim()
      .slice(0, 200),
    ...(url ? { url } : {}),
  };
}

/**
 * Cleans the model's draft: unique refs, parents that exist and don't form a cycle, depth at most four,
 * fit between 0 and 100, and types checked against the project's.
 */
export function cleanDraft(raw: unknown, knownTypes: readonly string[]): { items: DraftItem[]; issues: DraftIssue[] } {
  const issues: DraftIssue[] = [];
  const items: DraftItem[] = [];
  const refs = new Set<string>();
  const typeByLower = new Map(knownTypes.map((type) => [type.toLowerCase(), type]));
  for (const [index, entry] of (Array.isArray(raw) ? raw : []).entries()) {
    if (!entry || typeof entry !== "object") continue;
    const source = entry as Record<string, unknown>;
    const title = String(source.title || "")
      .trim()
      .slice(0, 255);
    if (!title) continue;
    let ref = String(source.ref || "").trim() || `item-${index + 1}`;
    let n = 2;
    while (refs.has(ref)) ref = `${ref}-${n++}`;
    refs.add(ref);
    const wantedType = String(source.type || "").trim();
    const type = typeByLower.get(wantedType.toLowerCase()) || wantedType;
    const unknownType = !!knownTypes.length && !typeByLower.has(wantedType.toLowerCase());
    if (unknownType) issues.push({ ref, message: `"${wantedType}" is not a work item type in this project.` });
    const fit = Number(source.fit);
    const parentId = Number(source.parentId);
    const fields =
      source.fields && typeof source.fields === "object" && !Array.isArray(source.fields)
        ? { ...(source.fields as Record<string, unknown>) }
        : {};
    for (const key of ["System.Title", "System.Description", "Microsoft.VSTS.Common.AcceptanceCriteria", "System.WorkItemType"])
      delete fields[key];
    items.push({
      ref,
      type: type || "User Story",
      title,
      ...(source.parentRef ? { parentRef: String(source.parentRef).trim() } : {}),
      ...(Number.isSafeInteger(parentId) && parentId > 0 ? { parentId } : {}),
      description: String(source.description || "")
        .trim()
        .slice(0, 8000),
      ...(source.acceptanceCriteria ? { acceptanceCriteria: String(source.acceptanceCriteria).trim().slice(0, 4000) } : {}),
      fit: Number.isFinite(fit) ? Math.min(100, Math.max(0, Math.round(fit))) : 50,
      evidence: String(source.evidence || "")
        .trim()
        .slice(0, 400),
      fields,
      ...(unknownType ? { unknownType: true } : {}),
    });
    if (items.length >= MAX_DRAFT_ITEMS) {
      issues.push({ ref: "", message: `Only the first ${MAX_DRAFT_ITEMS} items are kept.` });
      break;
    }
  }
  // Parents must exist and must not loop; a bad parent makes the item a root.
  const byRef = new Map(items.map((item) => [item.ref, item]));
  for (const item of items) {
    if (!item.parentRef) continue;
    if (!byRef.has(item.parentRef)) {
      issues.push({ ref: item.ref, message: `Parent "${item.parentRef}" is not in the draft; the item is at the top level.` });
      delete item.parentRef;
    }
  }
  for (const item of items) {
    if (item.parentRef && loopsBack(item, byRef)) {
      issues.push({ ref: item.ref, message: "Its parents loop back to it; the item is at the top level." });
      delete item.parentRef;
    }
  }
  for (const item of items) {
    if (depthOf(item, byRef) > MAX_DEPTH) {
      issues.push({ ref: item.ref, message: `Deeper than ${MAX_DEPTH} levels; the item is at the top level.` });
      delete item.parentRef;
    }
  }
  return { items, issues };
}

function loopsBack(item: DraftItem, byRef: Map<string, DraftItem>): boolean {
  let cursor = item.parentRef ? byRef.get(item.parentRef) : undefined;
  for (let steps = 0; cursor && steps < 50; steps++) {
    if (cursor.ref === item.ref) return true;
    cursor = cursor.parentRef ? byRef.get(cursor.parentRef) : undefined;
  }
  return false;
}

export function depthOf(item: DraftItem, byRef: Map<string, DraftItem>): number {
  let depth = 1;
  let cursor = item;
  const seen = new Set<string>();
  while (cursor.parentRef && byRef.has(cursor.parentRef) && !seen.has(cursor.ref)) {
    seen.add(cursor.ref);
    cursor = byRef.get(cursor.parentRef)!;
    depth++;
    if (depth > 20) break;
  }
  return depth;
}

/** Items in tree order: each parent followed by its children, roots in draft order. */
export function treeOrder(items: DraftItem[]): { item: DraftItem; depth: number }[] {
  const children = new Map<string | undefined, DraftItem[]>();
  for (const item of items) {
    const list = children.get(item.parentRef) || [];
    list.push(item);
    children.set(item.parentRef, list);
  }
  const out: { item: DraftItem; depth: number }[] = [];
  const visit = (parent: string | undefined, depth: number, seen: Set<string>) => {
    for (const item of children.get(parent) || []) {
      if (seen.has(item.ref)) continue;
      seen.add(item.ref);
      out.push({ item, depth });
      visit(item.ref, depth + 1, seen);
    }
  };
  visit(undefined, 0, new Set());
  for (const item of items) if (!out.some((entry) => entry.item.ref === item.ref)) out.push({ item, depth: 0 });
  return out;
}

/** Refs an item may be moved under: every other included item that isn't one of its descendants. */
export function possibleParents(items: DraftItem[], ref: string): DraftItem[] {
  const descendants = new Set<string>();
  const collect = (parent: string) => {
    for (const item of items) {
      if (item.parentRef === parent && !descendants.has(item.ref)) {
        descendants.add(item.ref);
        collect(item.ref);
      }
    }
  };
  collect(ref);
  return items.filter((item) => item.ref !== ref && !descendants.has(item.ref));
}

export interface CreateItem {
  ref: string;
  type: string;
  title: string;
  parentRef?: string;
  parentId?: number;
  fields: Record<string, unknown>;
}

const CRITERIA_FIELD = "Microsoft.VSTS.Common.AcceptanceCriteria";

/** The create_work_items arguments for the included items; children of excluded items move up to the nearest included ancestor. */
export function toCreateItems(items: DraftItem[], included: ReadonlySet<string>, source: IntakeSource): CreateItem[] {
  const byRef = new Map(items.map((item) => [item.ref, item]));
  const nearestIncluded = (ref: string | undefined): string | undefined => {
    let cursor = ref ? byRef.get(ref) : undefined;
    const seen = new Set<string>();
    while (cursor && !included.has(cursor.ref) && !seen.has(cursor.ref)) {
      seen.add(cursor.ref);
      cursor = cursor.parentRef ? byRef.get(cursor.parentRef) : undefined;
    }
    return cursor && included.has(cursor.ref) ? cursor.ref : undefined;
  };
  const footer = source.label
    ? `\n\n---\nDrafted with StrideAI from ${source.url ? `[${source.label}](${source.url})` : source.label}.`
    : "";
  return treeOrder(items)
    .map((entry) => entry.item)
    .filter((item) => included.has(item.ref))
    .map((item) => {
      const parentRef = nearestIncluded(item.parentRef);
      const fields: Record<string, unknown> = { ...item.fields };
      const description = `${item.description}${parentRef ? "" : footer}`.trim();
      if (description) fields["System.Description"] = description;
      if (item.acceptanceCriteria) fields[CRITERIA_FIELD] = item.acceptanceCriteria;
      return {
        ref: item.ref,
        type: item.type,
        title: item.title,
        ...(parentRef ? { parentRef } : item.parentId ? { parentId: item.parentId } : {}),
        fields,
      };
    });
}

/** Answers as one message the model can read. */
export function answersMessage(questions: IntakeQuestion[], answers: Record<string, string>): string {
  const lines = questions.map((question, index) => {
    const answer = (answers[question.id] || "").trim();
    return `${index + 1}. ${question.question}\n   ${answer ? answer : question.assumption ? `(skipped; assume: ${question.assumption})` : "(skipped)"}`;
  });
  return `Here are my answers:\n${lines.join("\n")}\nNow draft the work items.`;
}
