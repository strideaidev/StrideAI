// Backlog Health scores work items against lenses: named sets of criteria the model judges with evidence.
// The model does the reading and judging; this file holds the lenses, the arithmetic, and the grades.

export interface Criterion {
  id: string;
  name: string;
  /** The question the model answers about the item, with a 0 to 3 score. */
  ask: string;
  /** 1 (nice to have) to 3 (essential). */
  weight: number;
}

export interface Lens {
  id: string;
  name: string;
  description: string;
  criteria: Criterion[];
  builtIn?: boolean;
}

export interface HealthSettings {
  /** The team's own lenses; one with a built-in ID replaces that lens. */
  lenses: Lens[];
  /** Built-in lenses the team turned off. */
  hidden: string[];
}

export const SCORE_MAX = 3;
export const MAX_LENSES = 12;
export const MAX_CRITERIA = 12;
export const MAX_ITEMS = 40;

const ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,40}$/;

const lens = (id: string, name: string, description: string, criteria: [string, string, string, number][]): Lens => ({
  id,
  name,
  description,
  builtIn: true,
  criteria: criteria.map(([cid, cname, ask, weight]) => ({ id: cid, name: cname, ask, weight })),
});

export const BUILT_IN_LENSES: Lens[] = [
  lens("clear-story", "Clear story", "Does the item say who needs what and why, in a size the team can deliver?", [
    ["who", "Who", "Does it name the user, role, or system the work is for?", 2],
    ["outcome", "Outcome", "Is it clear what changes for them when the work is done, not just what to build?", 3],
    ["scope", "Scope", "Are the boundaries clear: what is included, what is explicitly not?", 2],
    ["size", "Size", "Can the team finish it within one sprint, or is it clearly meant as a container for smaller items?", 2],
    ["independence", "Independence", "Can it be delivered without waiting for other unfinished items, or are the dependencies named?", 1],
    ["verifiable", "Verifiable", "Could someone tell that it is done by looking at the result?", 3],
  ]),
  lens("testable", "Testable", "Are the acceptance criteria good enough for a tester to decide pass or fail?", [
    ["present", "Criteria present", "Does the item have acceptance criteria (or equivalent checks) at all?", 3],
    ["one-behaviour", "One behaviour each", "Does each criterion check a single behaviour instead of bundling several?", 2],
    [
      "observable",
      "Observable results",
      "Do the criteria name what can be seen, stored, or sent, instead of words like 'works' or 'properly'?",
      3,
    ],
    ["unhappy", "Unhappy paths", "Are failures, invalid input, missing permission, and empty states covered where they matter?", 2],
    ["measurable", "Measurable limits", "Where limits matter (time, size, counts), are they stated with numbers?", 1],
    ["vocabulary", "Shared vocabulary", "Do the criteria use the team's domain words the same way the title and description do?", 1],
  ]),
  lens("worth-doing", "Worth doing now", "Does the item justify its place in the order?", [
    ["value", "Value stated", "Does it say what value it brings: revenue, cost, risk, satisfaction, compliance?", 3],
    ["beneficiary", "Who benefits", "Is it clear who gains and how many of them?", 2],
    ["urgency", "Why now", "Does it explain the cost of waiting: a date, a dependency, a growing problem?", 2],
    ["effort", "Effort known", "Is there an estimate or a size, or enough detail to make one?", 2],
    ["alignment", "Fits the goal", "Does it serve its parent feature or epic, or a stated team goal?", 2],
  ]),
  lens("risk-aware", "Risk-aware", "Has the team thought about what could go wrong?", [
    ["dependencies", "Dependencies named", "Are other teams, systems, vendors, or items it depends on written down?", 2],
    ["assumptions", "Assumptions listed", "Are the things taken for granted written down so they can be checked?", 2],
    ["failure", "Failure modes", "Does it consider what happens when the new behaviour fails or is misused?", 2],
    ["protection", "Security, privacy, compliance", "Where personal data, access, or regulations are touched, is it addressed?", 3],
    ["rollback", "Way back", "Is there a way to turn it off or roll it back if it goes wrong (flag, toggle, migration plan)?", 1],
  ]),
  lens("six-cs", "Six Cs", "Is the text clear, concise, complete, consistent, correct, and concrete?", [
    ["clear", "Clear", "Can a new team member understand what is asked without guessing or asking around?", 3],
    ["concise", "Concise", "Is every sentence needed, with no filler, repetition, or vague qualifiers?", 1],
    ["complete", "Complete", "Are the goal, scope, rules, and acceptance criteria all there, with nothing left to assume?", 3],
    ["consistent", "Consistent", "Do the title, description, criteria, and fields agree with each other and with the parent?", 2],
    ["correct", "Correct", "Are the facts, names, numbers, and references right, with no contradictions to what the project shows?", 2],
    ["concrete", "Concrete", "Are behaviours and limits specific (what, when, how much) instead of abstract?", 2],
  ]),
  lens("moscow-fit", "MoSCoW fit", "Does the item say clearly what must, should, could, and won't be delivered?", [
    ["must", "Must have", "Is the non-negotiable core of the item named, so the team knows what can't be cut?", 3],
    ["should", "Should have", "Are the important-but-not-vital parts labelled as such?", 2],
    ["could", "Could have", "Is it clear which parts can be dropped under time pressure without breaking the core?", 2],
    ["wont", "Won't have", "Does it say what is explicitly out of scope for now?", 2],
    ["consistency", "Priority consistency", "Do the item's priority field and the text agree, and does it fit the parent's priority?", 1],
  ]),
  lens("ready", "Ready for a sprint", "Does the item meet a typical Definition of Ready?", [
    ["title", "Clear title", "Does the title say what is being done, not just a component name?", 2],
    ["context", "Context", "Does the description explain the background a new team member would need?", 2],
    ["criteria", "Acceptance criteria", "Are there acceptance criteria the team agreed on?", 3],
    ["estimate", "Estimate", "Is it estimated or sized?", 2],
    ["owner", "Owner", "Is there a person or team responsible for it?", 1],
    ["blockers", "No open blockers", "Is nothing blocking the start, or is the blocker named with a plan?", 2],
    ["parent", "Linked to a goal", "Is it linked to a parent feature, epic, or objective?", 1],
  ]),
];

export function normalizeHealth(value: unknown): HealthSettings {
  const source = (value && typeof value === "object" ? value : {}) as Partial<HealthSettings>;
  const builtIn = new Set(BUILT_IN_LENSES.map((item) => item.id));
  const hidden = Array.isArray(source.hidden) ? source.hidden.filter((id): id is string => typeof id === "string" && builtIn.has(id)) : [];
  const lenses: Lens[] = [];
  const seen = new Set<string>();
  for (const raw of Array.isArray(source.lenses) ? source.lenses : []) {
    const cleaned = cleanLens(raw);
    if (!cleaned || seen.has(cleaned.id)) continue;
    seen.add(cleaned.id);
    lenses.push(cleaned);
    if (lenses.length >= MAX_LENSES) break;
  }
  return { lenses, hidden: [...new Set(hidden)] };
}

function cleanLens(raw: unknown): Lens | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const source = raw as Partial<Lens>;
  const id = String(source.id || "")
    .trim()
    .toLowerCase();
  if (!ID_PATTERN.test(id)) return undefined;
  const criteria: Criterion[] = [];
  const seen = new Set<string>();
  for (const item of Array.isArray(source.criteria) ? source.criteria : []) {
    if (!item || typeof item !== "object") continue;
    const criterion = item as Partial<Criterion>;
    const cid = String(criterion.id || "")
      .trim()
      .toLowerCase();
    const name = String(criterion.name || "")
      .trim()
      .slice(0, 60);
    if (!ID_PATTERN.test(cid) || seen.has(cid) || !name) continue;
    seen.add(cid);
    const weight = Number(criterion.weight);
    criteria.push({
      id: cid,
      name,
      ask: String(criterion.ask || "")
        .trim()
        .slice(0, 300),
      weight: Number.isFinite(weight) ? Math.min(3, Math.max(1, Math.round(weight))) : 2,
    });
    if (criteria.length >= MAX_CRITERIA) break;
  }
  if (!criteria.length) return undefined;
  return {
    id,
    name:
      String(source.name || "")
        .trim()
        .slice(0, 60) || id,
    description: String(source.description || "")
      .trim()
      .slice(0, 300),
    criteria,
  };
}

/** The lenses a project uses: built-in ones that aren't hidden, replaced or followed by the team's own. */
export function availableLenses(settings: HealthSettings): Lens[] {
  const own = new Map(settings.lenses.map((item) => [item.id, item]));
  const hidden = new Set(settings.hidden);
  const result: Lens[] = [];
  for (const builtIn of BUILT_IN_LENSES) {
    const replacement = own.get(builtIn.id);
    if (replacement) result.push(replacement);
    else if (!hidden.has(builtIn.id)) result.push(builtIn);
  }
  for (const item of settings.lenses) if (!BUILT_IN_LENSES.some((builtIn) => builtIn.id === item.id)) result.push(item);
  return result;
}

/** A slug for a new lens or criterion from its name. */
export function slug(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

export type Grade = "A" | "B" | "C" | "D";

export function gradeOf(percent: number): Grade {
  if (percent >= 85) return "A";
  if (percent >= 70) return "B";
  if (percent >= 50) return "C";
  return "D";
}

export interface CriterionScore {
  criterion: string;
  /** 0 missing, 1 weak, 2 fair, 3 strong. */
  score: number;
  evidence: string;
}

export interface ItemScore {
  id: number;
  scores: CriterionScore[];
  /** The model's one-line summary of what to fix first. */
  note: string;
  percent: number;
  grade: Grade;
  /** Criteria scored 0 or 1, heaviest first. */
  weak: string[];
}

/** Cleans the model's scores for one item against the lens and works out its weighted percentage. */
export function scoreItem(lens: Lens, id: number, rawScores: unknown, note: unknown): ItemScore {
  const byId = new Map(lens.criteria.map((criterion) => [criterion.id, criterion]));
  const seen = new Map<string, CriterionScore>();
  for (const raw of Array.isArray(rawScores) ? rawScores : []) {
    if (!raw || typeof raw !== "object") continue;
    const entry = raw as Partial<CriterionScore>;
    const criterionId = String(entry.criterion || "")
      .trim()
      .toLowerCase();
    if (!byId.has(criterionId) || seen.has(criterionId)) continue;
    const value = Number(entry.score);
    seen.set(criterionId, {
      criterion: criterionId,
      score: Number.isFinite(value) ? Math.min(SCORE_MAX, Math.max(0, Math.round(value))) : 0,
      evidence: String(entry.evidence || "")
        .trim()
        .slice(0, 300),
    });
  }
  // A criterion the model skipped counts as missing, so a partial answer can't inflate the grade.
  const scores = lens.criteria.map((criterion) => seen.get(criterion.id) || { criterion: criterion.id, score: 0, evidence: "" });
  const total = lens.criteria.reduce((sum, criterion) => sum + criterion.weight * SCORE_MAX, 0);
  const earned = scores.reduce((sum, entry) => sum + (byId.get(entry.criterion)?.weight || 0) * entry.score, 0);
  const percent = total ? Math.round((earned / total) * 100) : 0;
  const weak = scores
    .filter((entry) => entry.score <= 1)
    .sort((a, b) => (byId.get(b.criterion)?.weight || 0) - (byId.get(a.criterion)?.weight || 0) || a.score - b.score)
    .map((entry) => entry.criterion);
  return {
    id,
    scores,
    note: String(note || "")
      .trim()
      .slice(0, 300),
    percent,
    grade: gradeOf(percent),
    weak,
  };
}

export interface HealthSummary {
  count: number;
  average: number;
  grade: Grade;
  distribution: Record<Grade, number>;
  /** Average score per criterion in percent, weakest first. */
  criteria: { id: string; name: string; weight: number; percent: number; weakItems: number }[];
}

export function summarizeHealth(lens: Lens, items: ItemScore[]): HealthSummary {
  const distribution: Record<Grade, number> = { A: 0, B: 0, C: 0, D: 0 };
  for (const item of items) distribution[item.grade]++;
  const average = items.length ? Math.round(items.reduce((sum, item) => sum + item.percent, 0) / items.length) : 0;
  const criteria = lens.criteria
    .map((criterion) => {
      const scores = items.map((item) => item.scores.find((entry) => entry.criterion === criterion.id)?.score ?? 0);
      const percent = scores.length ? Math.round((scores.reduce((sum, score) => sum + score, 0) / (scores.length * SCORE_MAX)) * 100) : 0;
      return {
        id: criterion.id,
        name: criterion.name,
        weight: criterion.weight,
        percent,
        weakItems: scores.filter((score) => score <= 1).length,
      };
    })
    .sort((a, b) => a.percent - b.percent || b.weight - a.weight);
  return { count: items.length, average, grade: gradeOf(average), distribution, criteria };
}

/** A past check of the same lens and scope, kept for the trend. */
export interface HealthRun {
  at: number;
  lens: string;
  /** What was checked, such as "sprint:Project\\Sprint 12" or "backlog:Team A". */
  scope: string;
  count: number;
  average: number;
  by: string;
}

export const MAX_RUNS = 300;

/** Runs as stored in extension data, which any project member can write: only entries with the expected types. */
export function cleanRuns(value: unknown): HealthRun[] {
  if (!Array.isArray(value)) return [];
  return value.filter((run): run is HealthRun => {
    const entry = run as Partial<HealthRun> | null;
    return (
      !!entry &&
      typeof entry === "object" &&
      [entry.at, entry.count, entry.average].every((field) => typeof field === "number" && Number.isFinite(field)) &&
      [entry.lens, entry.scope, entry.by].every((field) => typeof field === "string")
    );
  });
}

/** Adds a run and keeps the newest MAX_RUNS. */
export function appendRun(runs: HealthRun[], run: HealthRun): HealthRun[] {
  return [...runs.filter((item) => Number.isFinite(item.at) && item.lens && item.scope), run].sort((a, b) => a.at - b.at).slice(-MAX_RUNS);
}

/** The most recent earlier run of the same lens and scope, if any. */
export function previousRun(runs: HealthRun[], lens: string, scope: string, before: number): HealthRun | undefined {
  return [...runs].reverse().find((run) => run.lens === lens && run.scope === scope && run.at < before);
}
