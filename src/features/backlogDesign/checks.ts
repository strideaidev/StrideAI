// Checks in code, after the model: every item at the right level, stories that fit a sprint, criteria on every story,
// quotes really in the document, text written for its level rather than copied, and likely duplicates of existing work.
// Each problem becomes a flag the designer shows; nothing is silently changed except an impossible parent.
// Pure, so the tests and the design tool share it.
import { evidenceInSource } from "../intake/documentSafety";
import { completeness } from "./fieldPlan";
import { BugsBehavior, RoleMap, validParent } from "./levels";
import { DesignItem, Draft, Flag, FlagKind, similarity, words } from "./model";

/** Stories above this many points don't fit one sprint for most teams and are flagged to split. */
export const MAX_STORY_POINTS = 13;
/** Below this fit an item is only weakly supported by the document. */
export const LOW_FIT = 40;
/** Highest fit an item keeps when its quote isn't in the document. */
export const UNVERIFIED_FIT = 30;
const SHINGLE = 6;

/**
 * Share of an item's text that is copied from the source: the 6-word runs of the text also found in the source.
 * Text under 12 words is too short to judge.
 */
export function copiedShare(text: string, source: string): number {
  const own = words(text);
  if (own.length < 12) return 0;
  const runs = (list: string[]) => {
    const out = new Set<string>();
    for (let index = 0; index + SHINGLE <= list.length; index++) out.add(list.slice(index, index + SHINGLE).join(" "));
    return out;
  };
  const mine = runs(own);
  const theirs = runs(words(source));
  let shared = 0;
  for (const run of mine) if (theirs.has(run)) shared++;
  return mine.size ? shared / mine.size : 0;
}

export interface ExistingItem {
  id: number;
  title: string;
  type: string;
}

/** Flags on every item, from scratch; the draft's items are changed in place (flags, capped fit, broken parents). */
export function checkDraft(draft: Draft, documentText: string, existing: ExistingItem[] = [], bugs?: BugsBehavior): void {
  const byRef = new Map(draft.items.map((item) => [item.ref, item]));
  for (const item of draft.items) {
    const flags: Flag[] = [];
    const add = (kind: FlagKind, detail?: string) => flags.push(detail ? { kind, detail } : { kind });
    const parent = item.parentRef ? byRef.get(item.parentRef) : undefined;
    if (item.parentRef && !parent) delete item.parentRef;
    if (parent && !validParent(item, parent, draft.roles as RoleMap, bugs)) add("wrongLevel", parent.ref);
    if (item.role !== "testCase" && item.role !== "task" && documentText) {
      if (!item.evidence || !evidenceInSource(item.evidence, documentText)) {
        add("unverified");
        item.fit = Math.min(item.fit, UNVERIFIED_FIT);
      }
      if (copiedShare(`${item.title}\n${item.description}`, documentText) >= 0.5) add("copied");
    }
    if (item.fit < LOW_FIT && item.role !== "testCase" && item.role !== "task") add("lowFit");
    if ((item.role === "story" || item.role === "bug") && !item.scenarios.length && !item.checklist.length) add("noCriteria");
    if (item.role === "story" && (item.points || 0) > MAX_STORY_POINTS) add("tooBig", String(item.points));
    const specs = draft.fieldsByType[item.type] || [];
    const filled = completeness(item, specs, draft.skipped[item.type]);
    for (const ref of filled.people) add("needsPerson", ref);
    for (const ref of filled.empty) {
      const spec = specs.find((candidate) => candidate.ref === ref);
      if (spec?.kind === "pick") add("needsChoice", ref);
    }
    for (const ref of filled.guesses) add("aiGuess", ref);
    if (
      item.existingId === undefined &&
      (item.role === "feature" || item.role === "story" || item.role === "epic" || item.role === "bug")
    ) {
      const match = existing
        .filter((candidate) => candidate.type.toLowerCase() === item.type.toLowerCase())
        .map((candidate) => ({ candidate, score: similarity(candidate.title, item.title) }))
        .sort((a, b) => b.score - a.score)[0];
      if (match && match.score >= 0.6) add("duplicate", String(match.candidate.id));
    }
    // Rule problems come from the pre-check and stay until the item changes.
    for (const flag of item.flags) if (flag.kind === "rules") flags.push(flag);
    item.flags = flags;
  }
}

/** Flags that need a person's look before creating; the rest are information. */
export const ATTENTION: ReadonlySet<FlagKind> = new Set<FlagKind>([
  "unverified",
  "copied",
  "lowFit",
  "tooBig",
  "noCriteria",
  "needsChoice",
  "aiGuess",
  "duplicate",
  "wrongLevel",
  "rules",
]);

export const needsAttention = (item: DesignItem) => item.flags.some((flag) => ATTENTION.has(flag.kind));

/** Whether an item should start unselected: things the document doesn't support, or that already exist. */
export const startsExcluded = (item: DesignItem) =>
  item.flags.some((flag) => flag.kind === "unverified" || flag.kind === "duplicate" || flag.kind === "wrongLevel");

/** Totals for the designer's header: items by role, and the share of counted fields that have a value. */
export function draftTotals(draft: Draft): {
  byRole: Record<string, number>;
  included: number;
  fields: { total: number; filled: number; people: number };
  attention: number;
} {
  const byRole: Record<string, number> = {};
  const fields = { total: 0, filled: 0, people: 0 };
  let included = 0;
  let attention = 0;
  for (const item of draft.items) {
    if (!item.include) continue;
    included++;
    byRole[item.role] = (byRole[item.role] || 0) + 1;
    const filled = completeness(item, draft.fieldsByType[item.type] || [], draft.skipped[item.type]);
    fields.total += filled.total;
    fields.filled += filled.filled;
    fields.people += filled.people.length;
    if (needsAttention(item)) attention++;
  }
  return { byRole, included, fields, attention };
}

/** Re-import: the earlier item an item matches (same role and section, similar title), if any. */
export function matchEarlier(
  item: DesignItem,
  earlier: { ref: string; role: string; title: string; section?: string; id: number }[],
): { id: number; score: number } | undefined {
  const best = earlier
    .filter((candidate) => candidate.role === item.role && (candidate.section || "") === (item.section || ""))
    .map((candidate) => ({ id: candidate.id, score: similarity(candidate.title, item.title) }))
    .sort((a, b) => b.score - a.score)[0];
  return best && best.score >= 0.5 ? best : undefined;
}
