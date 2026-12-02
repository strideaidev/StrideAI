// From a reviewed draft to the work items Azure DevOps receives: tree order (parents before children, a story before its
// test cases), each item's fields in the project's own reference names, the links to add, and items created earlier
// from the same document updated instead of created again. Pure, so the tests and the create tool share it.
import { criteriaHtml, keywordsFor } from "./gherkin";
import { DesignItem, Draft, treeOrder } from "./model";

export const CRITERIA_FIELD = "Microsoft.VSTS.Common.AcceptanceCriteria";
const REPRO_FIELD = "Microsoft.VSTS.TCM.ReproSteps";
const STEPS_FIELD = "Microsoft.VSTS.TCM.Steps";
const ORIGINAL_ESTIMATE = "Microsoft.VSTS.Scheduling.OriginalEstimate";
const REMAINING_WORK = "Microsoft.VSTS.Scheduling.RemainingWork";
/** At most this many items are created by one approval. */
export const MAX_CREATE = 400;

export interface Entry {
  ref: string;
  type: string;
  title: string;
  fields: Record<string, unknown>;
  /** A parent in this run, or one created earlier (then parentId). */
  parentRef?: string;
  parentId?: number;
  /** Test cases: what they test, in this run or created earlier. */
  testsRef?: string;
  testsId?: number;
  /** Stories that must be done first, in this run or created earlier. */
  predecessorRefs: string[];
  predecessorIds: number[];
  /** Update this existing item instead of creating one. */
  existingId?: number;
}

export interface PlanOptions {
  /** Set the suggested sprints as iteration paths. */
  applySprints: boolean;
  /** The line under the description of top-level items, naming the document. */
  footer?: string;
}

/** The entries to send, in order. Items already created are skipped; excluded items pass their children up. */
export function buildEntries(draft: Draft, options: PlanOptions): Entry[] {
  const byRef = new Map(draft.items.map((item) => [item.ref, item]));
  const keywords = keywordsFor(draft.keywords);
  const has = (type: string, field: string) =>
    (draft.fieldsByType[type] || []).some((spec) => spec.ref.toLowerCase() === field.toLowerCase());
  /** The nearest ancestor that will exist: included in this run, created earlier, or existing. */
  const anchor = (ref: string | undefined): { ref?: string; id?: number } => {
    const seen = new Set<string>();
    let cursor = ref ? byRef.get(ref) : undefined;
    while (cursor && !seen.has(cursor.ref)) {
      seen.add(cursor.ref);
      const id = cursor.createdId ?? cursor.existingId;
      if (id) return { id };
      if (cursor.include) return { ref: cursor.ref };
      cursor = cursor.parentRef ? byRef.get(cursor.parentRef) : undefined;
    }
    return {};
  };
  const storyOf = (item: DesignItem): DesignItem | undefined => {
    const parent = item.parentRef ? byRef.get(item.parentRef) : item.testsRef ? byRef.get(item.testsRef) : undefined;
    return parent && (parent.role === "story" || parent.role === "bug") ? parent : undefined;
  };
  return treeOrder(draft.items)
    .map((entry) => entry.item)
    .filter((item) => item.include && !item.createdId)
    .slice(0, MAX_CREATE)
    .map((item): Entry => {
      const fields: Record<string, unknown> = {};
      for (const [ref, value] of Object.entries(item.fields)) if (value.value !== "") fields[ref] = value.value;
      const parent = item.role === "testCase" ? {} : anchor(item.parentRef);
      let description = item.description.trim();
      if (item.checklist.length && !has(item.type, CRITERIA_FIELD))
        description = `${description}\n\n${item.checklist.map((line) => `- ${line}`).join("\n")}`.trim();
      if (!parent.ref && !parent.id && options.footer) description = `${description}\n\n---\n${options.footer}`.trim();
      if (description) fields["System.Description"] = description;
      if ((item.scenarios.length || item.checklist.length) && has(item.type, CRITERIA_FIELD))
        fields[CRITERIA_FIELD] = criteriaHtml(item.scenarios, item.checklist, keywords);
      if (item.role === "bug" && item.reproSteps && has(item.type, REPRO_FIELD)) fields[REPRO_FIELD] = item.reproSteps;
      if (item.role === "testCase" && item.steps?.length) fields[STEPS_FIELD] = item.steps;
      if (item.points !== undefined && draft.pointsField && has(item.type, draft.pointsField)) fields[draft.pointsField] = item.points;
      if (item.hours !== undefined) {
        if (has(item.type, ORIGINAL_ESTIMATE)) fields[ORIGINAL_ESTIMATE] = item.hours;
        if (has(item.type, REMAINING_WORK)) fields[REMAINING_WORK] = item.hours;
      }
      if (item.existingId) {
        // An update changes what the document defines; where the item sits and who has it stay as they are.
        delete fields["System.AreaPath"];
        delete fields["System.IterationPath"];
        delete fields["System.AssignedTo"];
      } else {
        if (draft.areaPath && fields["System.AreaPath"] === undefined) fields["System.AreaPath"] = draft.areaPath;
        const sprint = item.sprint || storyOf(item)?.sprint;
        if (options.applySprints && sprint && fields["System.IterationPath"] === undefined) fields["System.IterationPath"] = sprint;
      }
      const tested = item.testsRef ? anchor(item.testsRef) : {};
      const predecessors = item.dependsOn.map((ref) => anchor(ref)).filter((target) => target.ref || target.id);
      return {
        ref: item.ref,
        type: item.type,
        title: item.title.trim().slice(0, 255),
        fields,
        ...(parent.ref ? { parentRef: parent.ref } : parent.id ? { parentId: parent.id } : {}),
        ...(tested.ref ? { testsRef: tested.ref } : tested.id ? { testsId: tested.id } : {}),
        predecessorRefs: predecessors.flatMap((target) => (target.ref ? [target.ref] : [])),
        predecessorIds: predecessors.flatMap((target) => (target.id ? [target.id] : [])),
        ...(item.existingId ? { existingId: item.existingId } : {}),
      };
    });
}

/** Counts for the approval card: new items by type, and updates. */
export function entryCounts(entries: Entry[]): { byType: Record<string, number>; created: number; updated: number } {
  const byType: Record<string, number> = {};
  let updated = 0;
  for (const entry of entries) {
    if (entry.existingId) updated++;
    else byType[entry.type] = (byType[entry.type] || 0) + 1;
  }
  return { byType, created: entries.length - updated, updated };
}
