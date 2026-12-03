// Quality Lens: one work item checked against one lens in one click. Code reads the item, one model call judges it and
// returns JSON, and code checks that answer: unknown criteria are dropped, every quote must really be in the item, and the
// score, the grade and how much each fix would add are worked out here, never taken from the model. Pure, so the tests
// and the tool share it.
import { textMark } from "../../lib/textMark";
import { AnswerError, record, text } from "../oneClick/modelJson";
import { Criterion, CriterionScore, gradeOf, Grade, isNotApplicable, Lens, SCORE_MAX, weightedPercent } from "./lenses";

/** Every criterion at "fair" or better: the ring drawn on the radar. */
export const TARGET_SCORE = 2;
export const MAX_QUOTES = 3;
export const MAX_QUADRANT_POINTS = 4;
const QUOTE_MAX = 220;
const QUOTE_MIN = 3;

export type FixField = "title" | "description" | "criteria";
export const FIX_FIELDS: FixField[] = ["title", "description", "criteria"];
export const QUADRANTS = ["strengths", "weaknesses", "opportunities", "threats"] as const;
export type Quadrant = (typeof QUADRANTS)[number];

/** The item's own text, as the model and the evidence map see it. */
export interface ItemText {
  title: string;
  description: string;
  criteria: string;
}

export interface ItemFacts {
  id: number;
  type: string;
  state: string;
  level: string;
  text: ItemText;
  tags?: string;
  estimate?: number;
  parent?: number;
  children: number;
  tests: number;
  related: number;
}

/** Where a quote sits in one of the item's fields, for the evidence map. */
export interface Span {
  field: FixField;
  start: number;
  end: number;
  criterion: string;
}

export interface Fix {
  field: FixField;
  /** Text to add to the field (or the new title). */
  text: string;
}

export interface CriterionResult {
  id: string;
  name: string;
  weight: number;
  score: number;
  na: boolean;
  reason: string;
  /** Quotes found in the item; quotes the model made up are dropped. */
  evidence: string[];
  /** What is missing, when the score is below the top. */
  gap: string;
  fix?: Fix;
  /** Points the overall score would gain if this criterion reached the top. */
  gain: number;
}

export interface QualityAnswer {
  summary: string;
  criteria: CriterionResult[];
  quadrants?: Record<Quadrant, string[]>;
  percent: number;
  grade: Grade;
  spans: Span[];
  /** Quotes the model gave that are not in the item. */
  dropped: number;
}

/** The lens a check uses when none was chosen: the one the item was checked with last, else one that fits its level. */
export function defaultLensId(level: string, isBug: boolean, lastUsed: string | undefined, available: Lens[]): string {
  const has = (id: string) => available.some((lens) => lens.id === id);
  if (lastUsed && has(lastUsed)) return lastUsed;
  const wanted = isBug ? "testable" : level === "portfolio" ? "six-cs" : level === "requirement" ? "invest" : "clear-story";
  return has(wanted) ? wanted : available[0]?.id || "";
}

const SCORE_WORDS = "0 missing, 1 weak, 2 fair, 3 strong";

export function qualitySystemPrompt(lens: Lens, languageName: string): string {
  const quadrant = lens.kind === "quadrant";
  const criteria = lens.criteria.map((criterion) => `- ${criterion.id} (${criterion.name}): ${criterion.ask}`).join("\n");
  const shape = quadrant
    ? `{"summary": "one sentence", "quadrants": {${QUADRANTS.map((name) => `"${name}": ["short point", ...]`).join(", ")}}}`
    : `{"summary": "one sentence: the state of the item and the one fix that matters most", "criteria": [{"id": "criterion id", "score": 0-3${
        lens.allowNa ? `, "na": false` : ""
      }, "reason": "one sentence", "quotes": ["exact words from the item"], "gap": "what is missing, or empty", "fix": {"field": "description" | "criteria" | "title", "text": "the text to add"}}]}`;
  return [
    `You are a senior business analyst and solution architect reviewing one Azure DevOps work item with the lens "${lens.name}": ${lens.description}`,
    quadrant ? `Sort what you find into these parts:\n${criteria}` : `Judge the item on every one of these criteria:\n${criteria}`,
    quadrant
      ? `Give at most ${MAX_QUADRANT_POINTS} short, concrete points per part, each about this item, and none that only repeats the item's title.`
      : [
          `Score each criterion ${SCORE_WORDS}. Judge only from the item's text and the facts given; what the item does not say scores 0 or 1, never a guess in its favour.`,
          lens.allowNa
            ? `When a criterion clearly does not apply to this item (for example no personal data is involved), set "na": true and score 0; it is left out of the score. Don't use it to excuse something missing.`
            : "",
          `Quotes are short phrases copied exactly, character for character, from the item's title, description or acceptance criteria, at most ${MAX_QUOTES} per criterion and only ones that show the score. Leave quotes empty when the item says nothing about it.`,
          `For every criterion below 3, write a fix the team can paste in: the exact text to add to the description or the acceptance criteria (Given/When/Then lines for acceptance criteria), or a better title. A fix adds what is missing; it never repeats what is there or invents business facts, numbers or names the item doesn't support, and it marks a needed decision as a question.`,
        ]
          .filter(Boolean)
          .join("\n"),
    `Write the summary, reasons, gaps, points and fixes in ${languageName}. Quotes stay in the item's own language.`,
    `Answer with one JSON object and nothing else, in this shape:\n${shape}`,
  ].join("\n\n");
}

/** `kept`: the scores of the last check when nothing the model sees has changed since; -1 stands for "does not apply". */
export function qualityUserPrompt(facts: ItemFacts, kept?: Record<string, number>): string {
  const keptLine = Object.entries(kept || {})
    .map(([id, score]) => `${id} ${score < 0 ? "does not apply" : score}`)
    .join(", ");
  return [
    `Work item #${facts.id} (${facts.type}, state ${facts.state}${facts.level ? `, ${facts.level} level` : ""})`,
    `Title: ${facts.text.title}`,
    ...(facts.tags ? [`Tags: ${facts.tags}`] : []),
    `Estimate: ${facts.estimate ?? "none"}`,
    `Parent: ${facts.parent ? `#${facts.parent}` : "none"}. Child items: ${facts.children}. Linked test cases: ${facts.tests}. Related items: ${facts.related}.`,
    "",
    "Description:",
    facts.text.description || "(empty)",
    "",
    "Acceptance criteria:",
    facts.text.criteria || "(empty)",
    ...(keptLine
      ? [
          "",
          `Nothing in this item has changed since its last check, so its scores stay as they were: ${keptLine}. Explain these scores; don't change them.`,
        ]
      : []),
  ].join("\n");
}

/**
 * A mark of everything the model is shown for a check: the lens and its criteria, and the item's text and facts.
 * While it stays the same, a check has nothing new to judge, so the last result is kept instead of scored again.
 */
export function qualityMark(lens: Lens, facts: ItemFacts): string {
  return textMark(
    JSON.stringify([
      lens.id,
      lens.kind || "",
      !!lens.allowNa,
      lens.criteria.map((criterion) => [criterion.id, criterion.ask, criterion.weight]),
      qualityUserPrompt(facts),
    ]),
  );
}

/** Finds `quote` in `source`, ignoring case and differences in spaces and line breaks. */
export function locate(source: string, quote: string): { start: number; end: number } | undefined {
  const words = quote.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return undefined;
  const pattern = words.map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s+");
  const match = new RegExp(pattern, "i").exec(source);
  return match ? { start: match.index, end: match.index + match[0].length } : undefined;
}

function readFix(value: unknown): Fix | undefined {
  const entry = record(value);
  if (!entry) return undefined;
  const field = String(entry.field || "").toLowerCase();
  const fixText = text(entry.text, 2000);
  const known = field === "acceptance criteria" || field === "acceptancecriteria" ? "criteria" : field;
  return fixText && (FIX_FIELDS as string[]).includes(known) ? { field: known as FixField, text: fixText } : undefined;
}

/** Points the weighted score gains when `criterion` goes from `score` to the top; 0 when it doesn't count. */
export function gainOf(criteria: Criterion[], scores: CriterionScore[], criterion: string): number {
  const now = weightedPercent(criteria, scores);
  const raised = scores.map((entry) => (entry.criterion === criterion && !entry.na ? { ...entry, score: SCORE_MAX } : entry));
  return Math.max(0, weightedPercent(criteria, raised) - now);
}

/** Checks the model's answer against the lens and the item. Throws AnswerError when it can't be used, so it is asked again. */
export function parseQuality(raw: Record<string, unknown>, lens: Lens, item: ItemText, kept?: Record<string, number>): QualityAnswer {
  const summary = text(raw.summary, 400);
  if (lens.kind === "quadrant") {
    const source = record(raw.quadrants) || {};
    const quadrants = Object.fromEntries(
      QUADRANTS.map((name) => [
        name,
        (Array.isArray(source[name]) ? (source[name] as unknown[]) : [])
          .map((point) => text(point, 240))
          .filter(Boolean)
          .slice(0, MAX_QUADRANT_POINTS),
      ]),
    ) as Record<Quadrant, string[]>;
    if (!QUADRANTS.some((name) => quadrants[name].length)) throw new AnswerError("The answer had no points in any quadrant.");
    return { summary, criteria: [], quadrants, percent: 0, grade: gradeOf(0), spans: [], dropped: 0 };
  }
  const list = Array.isArray(raw.criteria) ? raw.criteria : [];
  const byId = new Map<string, Record<string, unknown>>();
  for (const value of list) {
    const entry = record(value);
    const id = String(entry?.id ?? entry?.criterion ?? "")
      .trim()
      .toLowerCase();
    if (entry && lens.criteria.some((criterion) => criterion.id === id) && !byId.has(id)) byId.set(id, entry);
  }
  // Half the criteria missing means the model answered something else; ask again rather than score most of them 0.
  if (byId.size * 2 < lens.criteria.length) throw new AnswerError(`The answer scored ${byId.size} of ${lens.criteria.length} criteria.`);
  const fields: Record<FixField, string> = { title: item.title, description: item.description, criteria: item.criteria };
  const spans: Span[] = [];
  let dropped = 0;
  const scores: CriterionScore[] = [];
  const partial = lens.criteria.map((criterion) => {
    const entry = byId.get(criterion.id) || {};
    // Scores kept from the last check of the unchanged item win over what the model says this time.
    const keptScore = kept?.[criterion.id];
    const isKept = typeof keptScore === "number" && Number.isFinite(keptScore);
    const na = !!lens.allowNa && (isKept ? keptScore < 0 : isNotApplicable(entry.score, entry.na));
    const value = isKept ? keptScore : Number(entry.score);
    const score = !na && Number.isFinite(value) ? Math.min(SCORE_MAX, Math.max(0, Math.round(value))) : 0;
    scores.push({ criterion: criterion.id, score, evidence: "", ...(na ? { na: true } : {}) });
    const evidence: string[] = [];
    for (const quote of Array.isArray(entry.quotes) ? entry.quotes : []) {
      const words = text(quote, QUOTE_MAX);
      if (words.length < QUOTE_MIN || evidence.length >= MAX_QUOTES) continue;
      const field = FIX_FIELDS.find((name) => locate(fields[name], words));
      if (!field) {
        dropped++;
        continue;
      }
      const at = locate(fields[field], words)!;
      evidence.push(fields[field].slice(at.start, at.end));
      spans.push({ field, start: at.start, end: at.end, criterion: criterion.id });
    }
    const fix = !na && score < SCORE_MAX ? readFix(entry.fix) : undefined;
    return {
      id: criterion.id,
      name: criterion.name,
      weight: criterion.weight,
      score,
      na,
      reason: text(entry.reason, 300),
      evidence,
      gap: !na && score < SCORE_MAX ? text(entry.gap, 300) : "",
      ...(fix ? { fix } : {}),
    };
  });
  const criteria: CriterionResult[] = partial.map((entry) => ({ ...entry, gain: entry.na ? 0 : gainOf(lens.criteria, scores, entry.id) }));
  const percent = weightedPercent(lens.criteria, scores);
  spans.sort((a, b) => a.start - b.start);
  return { summary, criteria, percent, grade: gradeOf(percent), spans, dropped };
}

/** The fixes worth showing first: the ones that add the most points. */
export function fixesByGain(criteria: CriterionResult[]): CriterionResult[] {
  return criteria.filter((entry) => entry.fix && entry.gain > 0).sort((a, b) => b.gain - a.gain || b.weight - a.weight);
}

/** Breaks a field's text into plain and highlighted parts; overlapping quotes keep the first. */
export function splitBySpans(source: string, spans: Span[], field: FixField): { text: string; criterion?: string }[] {
  const parts: { text: string; criterion?: string }[] = [];
  let at = 0;
  for (const span of spans.filter((entry) => entry.field === field).sort((a, b) => a.start - b.start)) {
    if (span.start < at || span.end > source.length) continue;
    if (span.start > at) parts.push({ text: source.slice(at, span.start) });
    parts.push({ text: source.slice(span.start, span.end), criterion: span.criterion });
    at = span.end;
  }
  if (at < source.length) parts.push({ text: source.slice(at) });
  return parts;
}

const escape = (value: string) => value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

/** A fix's text as HTML for a rich-text field: list lines become a list, other lines paragraphs. */
export function fixHtml(value: string): string {
  const out: string[] = [];
  let list: string[] = [];
  const flush = () => {
    if (list.length) out.push(`<ul>${list.map((line) => `<li>${escape(line)}</li>`).join("")}</ul>`);
    list = [];
  };
  for (const line of value.split(/\r?\n/)) {
    const trimmed = line.trim();
    const bullet = /^[-*•]\s+(.*)$/.exec(trimmed);
    if (bullet) list.push(bullet[1]);
    else {
      flush();
      if (trimmed) out.push(`<p>${escape(trimmed)}</p>`);
    }
  }
  flush();
  return out.join("");
}

/** The field values that apply the chosen fixes: text added after what is there; the last title fix wins. */
export function fixedFields(
  current: { description: string; criteria: string },
  fixes: Fix[],
  refs: Record<FixField, string>,
): Record<string, string> {
  const result: Record<string, string> = {};
  const added: Record<"description" | "criteria", string[]> = { description: [], criteria: [] };
  for (const fix of fixes) {
    if (fix.field === "title") result[refs.title] = fix.text.replace(/\s+/g, " ").slice(0, 255);
    else added[fix.field].push(fixHtml(fix.text));
  }
  for (const field of ["description", "criteria"] as const)
    if (added[field].length) result[refs[field]] = `${current[field] || ""}${added[field].join("")}`;
  return result;
}

/** One stored check of an item through a lens, for the ghost shape on the radar and the change since then. */
export interface ItemCheck {
  key: string;
  at: number;
  percent: number;
  scores: Record<string, number>;
  by: string;
  /** qualityMark of what was checked; checks stored before 0.94 have none. */
  mark?: string;
}

export const MAX_ITEM_CHECKS = 600;
export const checkKey = (id: number, lens: string) => `${id}:${lens}`;

/** Adds a check, keeping the two newest per item and lens and MAX_ITEM_CHECKS overall. */
export function appendCheck(checks: ItemCheck[], check: ItemCheck): ItemCheck[] {
  const valid = checks.filter((entry) => entry && typeof entry.key === "string" && Number.isFinite(entry.at));
  const same = valid.filter((entry) => entry.key === check.key).sort((a, b) => b.at - a.at);
  const others = valid.filter((entry) => entry.key !== check.key);
  return [...others, ...same.slice(0, 1), check].sort((a, b) => a.at - b.at).slice(-MAX_ITEM_CHECKS);
}

/** The newest check of the item through the lens before `now`. */
export function lastCheck(checks: ItemCheck[], key: string, now: number): ItemCheck | undefined {
  return checks.filter((entry) => entry.key === key && entry.at < now).sort((a, b) => b.at - a.at)[0];
}

/** The lens the item was last checked with, if any. */
export function lastLensOf(checks: ItemCheck[], id: number): string | undefined {
  const prefix = `${id}:`;
  return checks
    .filter((entry) => entry.key.startsWith(prefix))
    .sort((a, b) => b.at - a.at)[0]
    ?.key.slice(prefix.length);
}
