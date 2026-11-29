import { personName, WorkItemUpdate } from "../../platform/ado";

const DAY = 86_400_000;

export function percentile(values: number[], p: number): number | undefined {
  if (!values.length) return undefined;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[index];
}

function round(value: number | undefined, digits = 1): number | undefined {
  if (value === undefined || !Number.isFinite(value)) return undefined;
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function days(from: string | undefined, to: string | number | undefined): number | undefined {
  const start = from ? Date.parse(from) : NaN;
  const end = typeof to === "number" ? to : to ? Date.parse(to) : NaN;
  return Number.isFinite(start) && Number.isFinite(end) && end >= start ? (end - start) / DAY : undefined;
}

const NOISE_FIELDS = new Set([
  "System.Rev",
  "System.ChangedDate",
  "System.ChangedBy",
  "System.AuthorizedDate",
  "System.AuthorizedAs",
  "System.RevisedDate",
  "System.Watermark",
  "System.PersonId",
  "System.AreaId",
  "System.IterationId",
  "System.NodeName",
  "System.CommentCount",
  "System.Id",
  "System.TeamProject",
  "System.CreatedDate",
  "System.CreatedBy",
  "System.BoardColumnDone",
  "System.ExternalLinkCount",
  "System.RelatedLinkCount",
  "System.HyperLinkCount",
  "System.AttachedFileCount",
  "System.RemoteLinkCount",
  "Microsoft.VSTS.Common.StateChangeDate",
  "Microsoft.VSTS.Common.ActivatedDate",
  "Microsoft.VSTS.Common.ActivatedBy",
  "Microsoft.VSTS.Common.ClosedDate",
  "Microsoft.VSTS.Common.ClosedBy",
  "Microsoft.VSTS.Common.ResolvedDate",
  "Microsoft.VSTS.Common.ResolvedBy",
]);
const TEXT_FIELDS = /Description|AcceptanceCriteria|ReproSteps|History|Steps|SystemInfo/;

function isNoise(field: string): boolean {
  return (
    NOISE_FIELDS.has(field) ||
    field.startsWith("WEF_") ||
    /^System\.(AreaLevel|IterationLevel)\d/.test(field) ||
    field.startsWith("System.Parent")
  );
}

function shortValue(field: string, value: unknown): string {
  if (value === undefined || value === null || value === "") return "∅";
  if (TEXT_FIELDS.test(field)) return "(text)";
  const text = typeof value === "object" ? personName(value) || JSON.stringify(value) : String(value);
  return text.length > 80 ? `${text.slice(0, 77)}…` : text;
}

function fieldName(field: string): string {
  return (field.split(".").pop() || field).replace(/([a-z])([A-Z])/g, "$1 $2");
}

export interface StatePeriod {
  state: string;
  from: string;
  to?: string;
  days: number;
  by?: string;
}

/** Turns work item updates into state periods, time per state, and a readable change log (newest first). */
export function historyOf(updates: WorkItemUpdate[], now = Date.now()) {
  const periods: StatePeriod[] = [];
  const changes: { date: string; by: string; changes: string[] }[] = [];
  let created: { date: string; by: string } | undefined;
  for (const update of updates) {
    const fields = update.fields || {};
    const date = String(fields["System.ChangedDate"]?.newValue || update.revisedDate || "");
    const by = update.revisedBy?.displayName || "";
    if (!created && fields["System.CreatedDate"]?.newValue) created = { date: String(fields["System.CreatedDate"].newValue), by };
    const stateChange = fields["System.State"];
    if (stateChange?.newValue !== undefined) {
      const previous = periods[periods.length - 1];
      if (previous) {
        previous.to = date;
        previous.days = round(days(previous.from, date) ?? 0) || 0;
      }
      periods.push({ state: String(stateChange.newValue), from: date, days: 0, by });
    }
    const described = Object.entries(fields)
      .filter(([field]) => !isNoise(field))
      .map(([field, change]) =>
        field === "System.History"
          ? "comment added"
          : `${fieldName(field)}: ${shortValue(field, change.oldValue)} → ${shortValue(field, change.newValue)}`,
      );
    for (const relation of update.relations?.added || []) described.push(`link added: ${relation.attributes?.name || relation.rel}`);
    for (const relation of update.relations?.removed || []) described.push(`link removed: ${relation.attributes?.name || relation.rel}`);
    if (described.length && update.rev !== 1) changes.push({ date, by, changes: described.slice(0, 12) });
  }
  const last = periods[periods.length - 1];
  if (last) last.days = round(days(last.from, now) ?? 0) || 0;
  const timeInState: Record<string, number> = {};
  for (const period of periods) timeInState[period.state] = round((timeInState[period.state] || 0) + period.days) || 0;
  return { created, currentState: last?.state, stateHistory: periods, timeInStateDays: timeInState, changes: changes.reverse() };
}

export interface FlowItem {
  id: number;
  title: string;
  type: string;
  created?: string;
  activated?: string;
  closed: string;
}

function weekStart(time: number): number {
  const date = new Date(time);
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  return date.getTime();
}

/** Weekly completed counts for the last `weeks` full and current weeks, oldest first. */
export function weeklyThroughput(closedDates: string[], weeks: number, now = Date.now()): { week: string; count: number }[] {
  const current = weekStart(now);
  const buckets = Array.from({ length: weeks }, (_, index) => ({ start: current - (weeks - 1 - index) * 7 * DAY, count: 0 }));
  for (const value of closedDates) {
    const time = Date.parse(value);
    if (!Number.isFinite(time)) continue;
    const bucket = buckets.find((item) => time >= item.start && time < item.start + 7 * DAY);
    if (bucket) bucket.count++;
  }
  return buckets.map((bucket) => ({ week: new Date(bucket.start).toISOString().slice(0, 10), count: bucket.count }));
}

export function flowMetrics(items: FlowItem[], weeks: number, now = Date.now()) {
  const cycle = items
    .map((item) => ({ item, value: days(item.activated, item.closed) }))
    .filter((entry): entry is { item: FlowItem; value: number } => entry.value !== undefined);
  const lead = items.map((item) => days(item.created, item.closed)).filter((value): value is number => value !== undefined);
  const throughput = weeklyThroughput(
    items.map((item) => item.closed),
    weeks,
    now,
  );
  // The current week is still running, so averages use full weeks only.
  const fullWeeks = throughput.slice(0, -1).map((week) => week.count);
  const stats = (values: number[]) => ({
    median: round(percentile(values, 50)),
    p85: round(percentile(values, 85)),
    p95: round(percentile(values, 95)),
    average: round(values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : undefined),
  });
  // One dot per finished item for the scatter chart, as [id, closed day, days]: cycle time, or lead time when start dates aren't recorded.
  const useCycle = cycle.length > 0;
  const scatter = items
    .map((item) => ({ item, value: useCycle ? days(item.activated, item.closed) : days(item.created, item.closed) }))
    .filter((entry): entry is { item: FlowItem; value: number } => entry.value !== undefined)
    // Newest first, so a shortened list keeps the recent items.
    .sort((a, b) => b.item.closed.localeCompare(a.item.closed))
    .slice(0, 250)
    .map((entry) => [entry.item.id, entry.item.closed.slice(0, 10), round(entry.value) ?? 0] as [number, string, number]);
  return {
    completed: items.length,
    cycleTimeDays: cycle.length ? stats(cycle.map((entry) => entry.value)) : undefined,
    leadTimeDays: lead.length ? stats(lead) : undefined,
    throughputPerWeek: throughput,
    averageThroughputPerWeek: round(fullWeeks.length ? fullWeeks.reduce((sum, value) => sum + value, 0) / fullWeeks.length : undefined),
    slowest: [...cycle]
      .sort((a, b) => b.value - a.value)
      .slice(0, 5)
      .map((entry) => ({ id: entry.item.id, title: entry.item.title, cycleTimeDays: round(entry.value) })),
    scatterMetric: scatter.length ? (useCycle ? "cycle" : "lead") : undefined,
    scatter: scatter.length ? scatter : undefined,
  };
}

const CONFIDENCES = [50, 70, 85, 95];

/** Monte Carlo: weeks needed to finish `remaining` items, sampling past weekly throughput. */
export function forecastCompletion(samples: number[], remaining: number, now = Date.now(), runs = 10_000) {
  if (!samples.length || !samples.some((value) => value > 0))
    return { error: "No items were completed in the sampled weeks, so a forecast is not possible." };
  if (remaining <= 0) return { remaining: 0, note: "Nothing is left to do." };
  const weeksNeeded: number[] = [];
  for (let run = 0; run < runs; run++) {
    let done = 0;
    let weeks = 0;
    while (done < remaining && weeks < 520) {
      done += samples[Math.floor(Math.random() * samples.length)];
      weeks++;
    }
    weeksNeeded.push(weeks);
  }
  return {
    remaining,
    sampledWeeks: samples.length,
    forecast: CONFIDENCES.map((confidence) => {
      const weeks = percentile(weeksNeeded, confidence) || 0;
      return { confidence: `${confidence}%`, weeks, date: new Date(now + weeks * 7 * DAY).toISOString().slice(0, 10) };
    }),
  };
}

/** Monte Carlo: how many items will be done by `date`, at each confidence level. */
export function forecastByDate(samples: number[], date: string, now = Date.now(), runs = 10_000) {
  const weeks = Math.floor((Date.parse(date) - now) / (7 * DAY));
  if (!Number.isFinite(weeks) || weeks < 1) return { error: "The date must be at least one week in the future." };
  if (!samples.length) return { error: "No throughput history is available." };
  const totals: number[] = [];
  for (let run = 0; run < runs; run++) {
    let done = 0;
    for (let week = 0; week < weeks; week++) done += samples[Math.floor(Math.random() * samples.length)];
    totals.push(done);
  }
  return {
    date,
    weeks,
    // At 85% confidence, at least this many items are done in 85% of the simulations.
    forecast: CONFIDENCES.map((confidence) => ({ confidence: `${confidence}%`, atLeastItems: percentile(totals, 100 - confidence) || 0 })),
  };
}

const STOP_WORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "from",
  "that",
  "this",
  "when",
  "into",
  "are",
  "not",
  "can",
  "should",
  "will",
  "have",
  "has",
  "was",
  "were",
  "but",
  "all",
  "any",
  "out",
  "via",
  "its",
  "our",
  "you",
  "your",
  "they",
  "them",
  "then",
  "than",
  "there",
  "what",
  "which",
  "who",
  "ve",
  "ile",
  "için",
  "bir",
  "bu",
  "şu",
  "olarak",
  "olan",
  "gibi",
  "daha",
  "çok",
  "ama",
  "veya",
  "ki",
  "de",
  "da",
  "mi",
  "ne",
  "en",
]);

export function tokens(text: string): Set<string> {
  return new Set(
    text
      .toLocaleLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((word) => word.length >= 3 && !STOP_WORDS.has(word)),
  );
}

export function jaccard(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let shared = 0;
  for (const word of a) if (b.has(word)) shared++;
  return shared / (a.size + b.size - shared);
}

/** 0 to 1: how likely two items describe the same thing, weighted towards titles. */
export function similarity(titleA: string, textA: string, titleB: string, textB: string): number {
  const title = jaccard(tokens(titleA), tokens(titleB));
  const all = jaccard(tokens(`${titleA} ${textA}`), tokens(`${titleB} ${textB}`));
  return Math.round((0.65 * title + 0.35 * all) * 100) / 100;
}

/** The most distinctive words of a title, for a CONTAINS search. */
export function keywords(text: string, count = 4): string[] {
  return [...tokens(text)].sort((a, b) => b.length - a.length).slice(0, count);
}

export interface QualityItem {
  id: number;
  title: string;
  type: string;
  state: string;
  description: string;
  /** undefined when the type has no acceptance criteria field. */
  acceptanceCriteria?: string;
  /** undefined when the type has no estimate field. */
  estimate?: number | null;
  assignedTo: string;
  changed: string;
  inSprint: boolean;
  /** undefined when parent information is unavailable. */
  hasParent?: boolean;
  isRequirement: boolean;
}

export type QualityIssue =
  "noDescription" | "noAcceptanceCriteria" | "notEstimated" | "tooBig" | "vagueTitle" | "stale" | "unassignedInSprint" | "noParent";

export function qualityIssues(item: QualityItem, options: { now?: number; staleDays?: number; bigEstimate?: number } = {}): QualityIssue[] {
  const now = options.now ?? Date.now();
  const issues: QualityIssue[] = [];
  if (item.description.trim().length < 20) issues.push("noDescription");
  if (item.acceptanceCriteria !== undefined && item.acceptanceCriteria.trim().length < 10 && item.isRequirement)
    issues.push("noAcceptanceCriteria");
  if (item.estimate !== undefined && (item.estimate === null || item.estimate <= 0)) issues.push("notEstimated");
  if (typeof item.estimate === "number" && item.isRequirement && item.estimate >= (options.bigEstimate ?? 13)) issues.push("tooBig");
  if (tokens(item.title).size < 2 || item.title.trim().length < 12) issues.push("vagueTitle");
  if ((days(item.changed, now) ?? 0) > (options.staleDays ?? 30)) issues.push("stale");
  if (item.inSprint && !item.assignedTo) issues.push("unassignedInSprint");
  if (item.hasParent === false && item.isRequirement) issues.push("noParent");
  return issues;
}

/** Pairs of items that look like duplicates, most similar first. */
export function duplicatePairs(items: { id: number; title: string; text: string }[], threshold = 0.5) {
  const pairs: { a: number; b: number; score: number }[] = [];
  const prepared = items.map((item) => ({ ...item, titleTokens: tokens(item.title), allTokens: tokens(`${item.title} ${item.text}`) }));
  for (let i = 0; i < prepared.length; i++) {
    for (let j = i + 1; j < prepared.length; j++) {
      const score =
        0.65 * jaccard(prepared[i].titleTokens, prepared[j].titleTokens) + 0.35 * jaccard(prepared[i].allTokens, prepared[j].allTokens);
      if (score >= threshold) pairs.push({ a: prepared[i].id, b: prepared[j].id, score: Math.round(score * 100) / 100 });
    }
  }
  return pairs.sort((x, y) => y.score - x.score).slice(0, 25);
}
