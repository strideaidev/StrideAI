// Pure SAFe calculations, so they can be tested.

import { IterationNode, validIterationName } from "../../platform/ado";

export { validIterationName };

export interface Sprint {
  path: string;
  name: string;
  start?: string;
  finish?: string;
}

export interface Pi extends Sprint {
  sprints: Sprint[];
}

const lower = (value: string) => value.toLowerCase();

/** Planning Intervals: iterations below the root whose children include dated sprints with no children of their own. */
export function findPis(nodes: IterationNode[]): Pi[] {
  const byParent = new Map<string, IterationNode[]>();
  for (const node of nodes) {
    const parent = node.path.split("\\").slice(0, -1).join("\\");
    if (node.depth > 0) byParent.set(lower(parent), [...(byParent.get(lower(parent)) || []), node]);
  }
  const pis: Pi[] = [];
  for (const node of nodes) {
    if (node.depth < 1 || !node.childCount) continue;
    const sprints = (byParent.get(lower(node.path)) || [])
      .filter((child) => !child.childCount && child.start && child.finish)
      .sort((a, b) => (a.start || "").localeCompare(b.start || ""))
      .map(({ path, name, start, finish }) => ({ path, name, start, finish }));
    if (!sprints.length) continue;
    pis.push({
      path: node.path,
      name: node.name,
      start: node.start || sprints[0].start,
      finish: node.finish || sprints[sprints.length - 1].finish,
      sprints,
    });
  }
  return pis.sort((a, b) => (a.start || "").localeCompare(b.start || ""));
}

/** The PI the user means: current (the default), next, previous, or one named by name or path. */
export function pickPi(pis: Pi[], wanted: string | undefined, today: string): Pi | undefined {
  const key = lower((wanted || "current").trim());
  const current = pis.find((pi) => (pi.start || "") <= today && today <= (pi.finish || ""));
  if (["current", "this", "mevcut", "bu", "şu anki"].includes(key))
    return current || pis.find((pi) => (pi.start || "") > today) || pis[pis.length - 1];
  if (["next", "sonraki", "gelecek"].includes(key)) return pis.find((pi) => (pi.start || "") > today);
  if (["previous", "last", "önceki", "geçen"].includes(key)) return [...pis].reverse().find((pi) => (pi.finish || "") < today);
  return (
    pis.find((pi) => lower(pi.path) === key || lower(pi.name) === key) ||
    pis.find((pi) => lower(pi.path).endsWith(`\\${key}`)) ||
    pis.find((pi) => lower(pi.name).includes(key) || key.includes(lower(pi.name)))
  );
}

/** The sprint of the PI an iteration path is in, or -1 when it's the PI itself or outside it. */
export function sprintIndex(pi: Pi, iterationPath: unknown): number {
  const path = lower(String(iterationPath || ""));
  return pi.sprints.findIndex((sprint) => path === lower(sprint.path) || path.startsWith(`${lower(sprint.path)}\\`));
}

export interface TeamAreas {
  name: string;
  areas: { value: string; includeChildren: boolean }[];
}

/** The team that owns an area path; the most specific area wins when teams overlap. */
export function teamOf(areaPath: unknown, teams: TeamAreas[]): string | undefined {
  const path = lower(String(areaPath || ""));
  let best: { name: string; length: number } | undefined;
  for (const team of teams) {
    for (const area of team.areas) {
      const value = lower(area.value);
      if (path === value || (area.includeChildren && path.startsWith(`${value}\\`))) {
        if (!best || value.length > best.length) best = { name: team.name, length: value.length };
      }
    }
  }
  return best?.name;
}

export type DependencyHealth = "done" | "healthy" | "atRisk" | "critical";

/** SAFe program board rating: the item needed must be planned in an earlier sprint than the item that needs it. */
export function dependencyHealth(predecessorSprint: number, successorSprint: number, predecessorDone: boolean): DependencyHealth {
  if (predecessorDone) return "done";
  if (predecessorSprint < 0) return "critical";
  if (successorSprint < 0) return "atRisk";
  if (predecessorSprint < successorSprint) return "healthy";
  return predecessorSprint === successorSprint ? "atRisk" : "critical";
}

export interface WsjfInput {
  businessValue?: number;
  timeCriticality?: number;
  riskReduction?: number;
  jobSize?: number;
}

/** WSJF = (business value + time criticality + risk reduction or opportunity enablement) / job size; undefined while a needed value is missing. */
export function wsjf(
  values: WsjfInput,
  riskReductionTracked: boolean,
): { costOfDelay?: number; score?: number; missing: (keyof WsjfInput)[] } {
  const missing: (keyof WsjfInput)[] = [];
  const has = (value: number | undefined) => typeof value === "number" && Number.isFinite(value);
  if (!has(values.businessValue)) missing.push("businessValue");
  if (!has(values.timeCriticality)) missing.push("timeCriticality");
  if (riskReductionTracked && !has(values.riskReduction)) missing.push("riskReduction");
  if (!has(values.jobSize) || (values.jobSize as number) <= 0) missing.push("jobSize");
  if (missing.length) return { missing };
  const costOfDelay = (values.businessValue || 0) + (values.timeCriticality || 0) + (values.riskReduction || 0);
  return { costOfDelay, score: Math.round((costOfDelay / (values.jobSize as number)) * 100) / 100, missing };
}

export interface Objective {
  committed: boolean;
  planned?: number;
  actual?: number;
}

/** PI predictability: actual business value of all objectives against the planned value of the committed ones. */
export function predictability(objectives: Objective[]): { planned: number; actual: number; percent?: number; scored: boolean } {
  const planned = objectives.filter((item) => item.committed).reduce((sum, item) => sum + (item.planned || 0), 0);
  const scored = objectives.some((item) => typeof item.actual === "number");
  const actual = objectives.reduce((sum, item) => sum + (item.actual || 0), 0);
  return { planned, actual, scored, percent: scored && planned > 0 ? Math.round((actual / planned) * 100) : undefined };
}

export const ROAM = ["resolved", "owned", "accepted", "mitigated"] as const;
export type Roam = (typeof ROAM)[number];

/** The ROAM status from a field value such as "Owned" or "O - Owned", or from tags such as "ROAM: Accepted". */
export function roamOf(field: unknown, tags: unknown): Roam | undefined {
  const fromText = (text: string) => ROAM.find((status) => new RegExp(`(^|[^a-z])${status}([^a-z]|$)`, "i").test(text));
  const value = typeof field === "string" ? fromText(field) : undefined;
  if (value) return value;
  const list = String(tags || "")
    .split(";")
    .map((tag) => tag.trim())
    .filter(Boolean);
  for (const tag of list) {
    const status = fromText(tag.replace(/^roam\s*[:=-]?\s*/i, ""));
    if (status) return status;
  }
  return undefined;
}

const WORDS: [RegExp, number][] = [
  [/very ?high|critical|severe|kritik/i, 5],
  [/high|major|yüksek/i, 4],
  [/medium|moderate|orta/i, 3],
  [/very ?low|minimal/i, 1],
  [/low|minor|düşük/i, 2],
];

/** A probability or impact on a 1 to 5 scale, from 1-5 numbers, percentages, or words such as High or "2 - High". */
export function scale5(value: unknown): number | undefined {
  if (typeof value === "string") {
    const word = WORDS.find(([pattern]) => pattern.test(value));
    if (word) return word[1];
    const number = Number(value.trim().split(/\s/)[0]);
    return Number.isFinite(number) ? scale5(number) : undefined;
  }
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return undefined;
  if (value <= 1 && !Number.isInteger(value)) return Math.max(1, Math.ceil(value * 5));
  if (value <= 5) return Math.round(value);
  return value <= 100 ? Math.max(1, Math.min(5, Math.ceil(value / 20))) : undefined;
}

export function exposure(
  probability: number | undefined,
  impact: number | undefined,
): { score?: number; level?: "low" | "medium" | "high" } {
  if (!probability || !impact) return {};
  const score = probability * impact;
  return { score, level: score >= 12 ? "high" : score >= 5 ? "medium" : "low" };
}

export interface VerdictInput {
  today: string;
  start?: string;
  finish?: string;
  /** Days the scope forecast lands after the PI ends; negative is early. */
  forecastDaysLate?: number;
  forecastDone?: boolean;
  scopeDone: number;
  scopeTotal: number;
  criticalDependencies: number;
  highRisks: number;
  unroamedRisks: number;
  committedObjectives: number;
  committedDone: number;
  predictability?: number;
}

export type VerdictReason =
  | { key: "lateForecast"; days: number; tone: "bad" | "warning" }
  | { key: "onTimeForecast"; days: number; tone: "good" }
  | { key: "criticalDependencies"; count: number; tone: "warning" }
  | { key: "highRisks"; count: number; tone: "warning" }
  | { key: "unroamedRisks"; count: number; tone: "info" }
  | { key: "objectivesBehind"; done: number; total: number; tone: "warning" }
  | { key: "lowPredictability"; percent: number; tone: "warning" }
  | { key: "noProgress"; tone: "warning" }
  | { key: "notStarted"; tone: "info" }
  | { key: "finished"; tone: "good" };

/** One answer for "will we make the PI?": off track when the forecast is clearly late, at risk when anything needs attention. */
export function piVerdict(input: VerdictInput): { level: "onTrack" | "atRisk" | "offTrack"; elapsed: number; reasons: VerdictReason[] } {
  const reasons: VerdictReason[] = [];
  const days = (from?: string, to?: string) => (from && to ? Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) : 0);
  const length = Math.max(1, days(input.start, input.finish));
  const elapsed = !input.start || input.today < input.start ? 0 : Math.min(1, days(input.start, input.today) / length);
  if (input.scopeTotal > 0 && input.scopeDone >= input.scopeTotal) reasons.push({ key: "finished", tone: "good" });
  else if (elapsed === 0) reasons.push({ key: "notStarted", tone: "info" });
  else if (input.forecastDaysLate !== undefined) {
    if (input.forecastDaysLate > 0)
      reasons.push({
        key: "lateForecast",
        days: input.forecastDaysLate,
        tone: input.forecastDaysLate > Math.max(5, length * 0.1) ? "bad" : "warning",
      });
    else reasons.push({ key: "onTimeForecast", days: -input.forecastDaysLate, tone: "good" });
  } else if (!input.forecastDone && elapsed >= 0.25 && input.scopeTotal > 0) reasons.push({ key: "noProgress", tone: "warning" });
  if (input.criticalDependencies) reasons.push({ key: "criticalDependencies", count: input.criticalDependencies, tone: "warning" });
  if (input.highRisks) reasons.push({ key: "highRisks", count: input.highRisks, tone: "warning" });
  if (input.unroamedRisks) reasons.push({ key: "unroamedRisks", count: input.unroamedRisks, tone: "info" });
  if (input.committedObjectives && elapsed >= 0.5 && input.committedDone / input.committedObjectives < elapsed - 0.25) {
    reasons.push({ key: "objectivesBehind", done: input.committedDone, total: input.committedObjectives, tone: "warning" });
  }
  if (input.predictability !== undefined && input.predictability < 80)
    reasons.push({ key: "lowPredictability", percent: input.predictability, tone: "warning" });
  const level = reasons.some((reason) => reason.tone === "bad")
    ? "offTrack"
    : reasons.some((reason) => reason.tone === "warning")
      ? "atRisk"
      : "onTrack";
  return { level, elapsed: Math.round(elapsed * 100) / 100, reasons };
}

const addDays = (day: string, count: number) => {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
};

/** The sprints of a new PI: back to back, each ending on the last weekday before the next one starts, with an optional Innovation and Planning sprint at the end. */
export function piSprints(name: string, start: string, sprints: number, weeks: number, ipSprint: boolean): Sprint[] {
  const list: Sprint[] = [];
  const total = sprints + (ipSprint ? 1 : 0);
  for (let index = 0; index < total; index++) {
    const from = addDays(start, index * weeks * 7);
    let to = addDays(from, weeks * 7 - 1);
    while ([0, 6].includes(new Date(`${to}T00:00:00Z`).getUTCDay()) && to > from) to = addDays(to, -1);
    list.push({ path: "", name: ipSprint && index === total - 1 ? `${name} IP` : `${name} Sprint ${index + 1}`, start: from, finish: to });
  }
  return list;
}
