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
  /** "quadrant": the lens sorts findings into its criteria (SWOT) instead of scoring them. */
  kind?: "quadrant";
  /** A criterion may not apply to an item (a coverage lens such as STRIDE); it is then left out of the score. */
  allowNa?: boolean;
  /** Where the public framework comes from, shown with the lens. */
  source?: string;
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

const lens = (
  id: string,
  name: string,
  description: string,
  criteria: [string, string, string, number][],
  extra: Pick<Lens, "kind" | "allowNa" | "source"> = {},
): Lens => ({
  id,
  name,
  description,
  builtIn: true,
  criteria: criteria.map(([cid, cname, ask, weight]) => ({ id: cid, name: cname, ask, weight })),
  ...extra,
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
  // Public frameworks, in StrideAI's own words. Only the frameworks' names and the names of their parts come from them.
  lens(
    "invest",
    "INVEST",
    "Is the story independent, negotiable, valuable, estimable, small and testable?",
    [
      [
        "independent",
        "Independent",
        "Can it be built and released without waiting for another unfinished story, or are the dependencies named?",
        2,
      ],
      ["negotiable", "Negotiable", "Does it state the need and leave the details of the solution open for the team to discuss?", 1],
      ["valuable", "Valuable", "Does it say who gains what, so the value to a user or the business is clear?", 3],
      ["estimable", "Estimable", "Is there enough detail, and no big unknown, for the team to size it?", 2],
      ["small", "Small", "Is it small enough to finish within one sprint?", 2],
      ["testable", "Testable", "Could a tester decide pass or fail from its acceptance criteria?", 3],
    ],
    { source: "Bill Wake, 2003" },
  ),
  lens(
    "three-cs",
    "Card, Conversation, Confirmation",
    "Does the story have a short statement of the need, the agreed details, and the tests that confirm it?",
    [
      ["card", "Card", "Is there a short statement of the need that fits on a card: who, what and why?", 2],
      ["conversation", "Conversation", "Are the open questions, decisions and details agreed with the team written down or linked?", 2],
      ["confirmation", "Confirmation", "Are there acceptance tests that confirm when the story is done?", 3],
    ],
    { source: "Ron Jeffries, 2001" },
  ),
  lens(
    "smart",
    "SMART",
    "Is the goal specific, measurable, achievable, relevant and time-bound?",
    [
      ["specific", "Specific", "Does it name exactly what will be achieved, and for whom?", 3],
      ["measurable", "Measurable", "Is there a number, metric or check that shows the goal was reached?", 3],
      ["achievable", "Achievable", "Is it realistic with the stated scope, people and constraints?", 2],
      ["relevant", "Relevant", "Does it serve its parent, a product goal or a stated business need?", 2],
      ["time-bound", "Time-bound", "Is there a date, sprint, release or deadline?", 1],
    ],
    { source: "George T. Doran, 1981" },
  ),
  lens(
    "incose",
    "INCOSE characteristics",
    "Does the requirement have the characteristics of a well-formed requirement?",
    [
      ["necessary", "Necessary", "Would something be missing or broken if this requirement were removed?", 2],
      ["appropriate", "Appropriate", "Is the detail right for this level, without design decisions that belong lower down?", 1],
      ["unambiguous", "Unambiguous", "Can it be read only one way, without vague words such as fast, easy or user-friendly?", 3],
      ["complete", "Complete", "Does it say everything needed, with no 'to be decided' and no missing conditions?", 3],
      ["singular", "Singular", "Does each statement express one need, not several joined by and or or?", 2],
      ["feasible", "Feasible", "Can it be built within known technology, cost and time limits?", 2],
      ["verifiable", "Verifiable", "Can it be shown to be met by a test, demonstration, inspection or analysis?", 3],
      ["correct", "Correct", "Does it match the stated need and its parent, with no contradictions?", 2],
      ["conforming", "Conforming", "Does it follow the team's agreed template, terms and wording rules?", 1],
    ],
    { source: "INCOSE Guide to Writing Requirements" },
  ),
  lens(
    "ears",
    "EARS patterns",
    "Are the requirement sentences written with the Easy Approach to Requirements Syntax?",
    [
      ["system", "Names the system", "Does each requirement say which system or component shall respond?", 2],
      ["trigger", "Event trigger", "Where an event causes the behaviour, is the trigger written as 'When ...'?", 2],
      ["state", "State or mode", "Where the behaviour depends on a state or mode, is it written as 'While ...'?", 1],
      ["unwanted", "Unwanted behaviour", "Are failures and unwanted situations written as 'If ..., then ...' with the response?", 3],
      ["optional", "Optional feature", "Where the behaviour applies only with a feature or setting, is it written as 'Where ...'?", 1],
      ["response", "One response each", "Does each sentence state one response the system shall give?", 2],
    ],
    { allowNa: true, source: "Alistair Mavin and others, 2009" },
  ),
  lens(
    "stride-threats",
    "STRIDE threats",
    "Does the item deal with each kind of security threat that applies to it?",
    [
      ["spoofing", "Spoofing", "Is it clear how users and systems prove who they are?", 3],
      ["tampering", "Tampering", "Is data protected from unauthorised change, in transit and at rest?", 2],
      ["repudiation", "Repudiation", "Are important actions logged so no one can deny them later?", 1],
      ["disclosure", "Information disclosure", "Is sensitive or personal data kept from people who should not see it?", 3],
      ["denial", "Denial of service", "Are limits, timeouts and protection against abuse considered?", 1],
      ["elevation", "Elevation of privilege", "Is it clear who may do what, and are the permission checks stated?", 3],
    ],
    { allowNa: true, source: "Loren Kohnfelder and Praerit Garg, 1999" },
  ),
  lens(
    "furps",
    "FURPS+",
    "Does the item cover the quality attributes that matter for it?",
    [
      ["functionality", "Functionality", "Are the features, capabilities and security needs described?", 3],
      ["usability", "Usability", "Are ease of use, accessibility, help and look and feel covered where they matter?", 2],
      ["reliability", "Reliability", "Are availability, failure handling, recovery and accuracy covered where they matter?", 2],
      ["performance", "Performance", "Are speed, throughput, capacity and response times stated with numbers where they matter?", 2],
      [
        "supportability",
        "Supportability",
        "Are testing, configuration, maintenance, logging and translation covered where they matter?",
        1,
      ],
      ["constraints", "Constraints (+)", "Are design, implementation, interface and physical limits named?", 1],
    ],
    { allowNa: true, source: "Robert Grady, 1992" },
  ),
  lens(
    "iso-25010",
    "ISO/IEC 25010 quality",
    "Does the item cover the product quality characteristics that matter for it?",
    [
      ["functional", "Functional suitability", "Is the needed function complete, correct and fit for the task?", 3],
      ["performance", "Performance efficiency", "Are time, resource and capacity needs stated where they matter?", 2],
      ["compatibility", "Compatibility", "Is working with other systems, data and environments covered where it matters?", 1],
      ["interaction", "Interaction capability", "Are learning, operating, accessibility and protection from user errors covered?", 2],
      ["reliability", "Reliability", "Are availability, fault tolerance and recovery covered where they matter?", 2],
      ["security", "Security", "Are confidentiality, integrity, accountability and authenticity covered where they matter?", 3],
      ["maintainability", "Maintainability", "Is it meant to be easy to change, test and reuse?", 1],
      ["flexibility", "Flexibility", "Are adapting, installing, scaling and moving to other environments covered where they matter?", 1],
      ["safety", "Safety", "Where people, property or the environment could be harmed, are hazards and safe failure covered?", 2],
    ],
    { allowNa: true, source: "ISO/IEC 25010:2023" },
  ),
  lens(
    "swot",
    "SWOT",
    "What are the item's strengths and weaknesses, and the opportunities and threats around it?",
    [
      ["strengths", "Strengths", "What is already good about the item: clear, valuable, well tested, well scoped?", 1],
      ["weaknesses", "Weaknesses", "What is unclear, missing, too big or untestable in the item?", 1],
      ["opportunities", "Opportunities", "What could the item gain or enable: reuse, more value, a simpler path?", 1],
      ["threats", "Threats", "What outside the item could hurt it: dependencies, rules, deadlines, other teams?", 1],
    ],
    { kind: "quadrant", source: "Strategic planning practice" },
  ),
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
    // A customized built-in lens keeps what makes it that lens: SWOT stays unscored, STRIDE keeps "does not apply".
    ...(source.kind === "quadrant" ? { kind: "quadrant" as const } : {}),
    ...(source.allowNa === true ? { allowNa: true } : {}),
    ...(typeof source.source === "string" && source.source.trim() ? { source: source.source.trim().slice(0, 80) } : {}),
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

/** A lens by ID, name, or part of its name. */
export function findLens(lenses: Lens[], wanted: string | undefined): Lens | undefined {
  if (!wanted) return undefined;
  const key = wanted.trim().toLowerCase();
  return (
    lenses.find((lens) => lens.id === key) ||
    lenses.find((lens) => lens.name.toLowerCase() === key) ||
    lenses.find((lens) => lens.name.toLowerCase().includes(key))
  );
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
  /** The criterion does not apply to this item (only on lenses that allow it); it is left out of the score. */
  na?: boolean;
}

/** Whether a raw score means "does not apply": "na", "n/a" or null with na set. */
export function isNotApplicable(raw: unknown, flag?: unknown): boolean {
  return flag === true || (typeof raw === "string" && /^\s*n\s*\/?\s*a\s*$/i.test(raw));
}

/** Weighted percentage of the criteria that apply; 0 when none do. */
export function weightedPercent(criteria: Criterion[], scores: CriterionScore[]): number {
  const weight = new Map(criteria.map((criterion) => [criterion.id, criterion.weight]));
  const counted = scores.filter((entry) => !entry.na && weight.has(entry.criterion));
  const total = counted.reduce((sum, entry) => sum + (weight.get(entry.criterion) || 0) * SCORE_MAX, 0);
  const earned = counted.reduce((sum, entry) => sum + (weight.get(entry.criterion) || 0) * entry.score, 0);
  return total ? Math.round((earned / total) * 100) : 0;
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
    const na = !!lens.allowNa && isNotApplicable(entry.score, (raw as { na?: unknown }).na);
    const value = Number(entry.score);
    seen.set(criterionId, {
      criterion: criterionId,
      score: !na && Number.isFinite(value) ? Math.min(SCORE_MAX, Math.max(0, Math.round(value))) : 0,
      evidence: String(entry.evidence || "")
        .trim()
        .slice(0, 300),
      ...(na ? { na: true } : {}),
    });
  }
  // A criterion the model skipped counts as missing, so a partial answer can't inflate the grade.
  const scores = lens.criteria.map((criterion) => seen.get(criterion.id) || { criterion: criterion.id, score: 0, evidence: "" });
  const percent = weightedPercent(lens.criteria, scores);
  const weak = scores
    .filter((entry) => !entry.na && entry.score <= 1)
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
  criteria: { id: string; name: string; weight: number; percent: number; weakItems: number; applies: number }[];
}

export function summarizeHealth(lens: Lens, items: ItemScore[]): HealthSummary {
  const distribution: Record<Grade, number> = { A: 0, B: 0, C: 0, D: 0 };
  for (const item of items) distribution[item.grade]++;
  const average = items.length ? Math.round(items.reduce((sum, item) => sum + item.percent, 0) / items.length) : 0;
  const criteria = lens.criteria
    .map((criterion) => {
      const scores = items
        .map((item) => item.scores.find((entry) => entry.criterion === criterion.id))
        .filter((entry) => !entry?.na)
        .map((entry) => entry?.score ?? 0);
      const percent = scores.length ? Math.round((scores.reduce((sum, score) => sum + score, 0) / (scores.length * SCORE_MAX)) * 100) : 0;
      return {
        id: criterion.id,
        name: criterion.name,
        weight: criterion.weight,
        percent,
        weakItems: scores.filter((score) => score <= 1).length,
        applies: scores.length,
      };
    })
    // Criteria that apply to no item go last: there is nothing to fix there.
    .sort((a, b) => Number(!a.applies) - Number(!b.applies) || a.percent - b.percent || b.weight - a.weight);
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
