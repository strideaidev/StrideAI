// Project maturity: a few measured numbers per dimension, each scored 0 to 100 between a "bad" and a "good" bound and
// shown as a level from 1 to 5. Pure, so every number is tested; the loader measures and the card only shows this.
// A number that can't be measured for a unit (no team, no deployment pipeline, no data) is left out of the score and
// says why, instead of counting as zero.

export const DIMENSIONS = ["backlog", "flow", "predictability", "quality", "delivery", "review"] as const;
export type Dimension = (typeof DIMENSIONS)[number];

export type MetricUnit = "percent" | "days" | "hours" | "perWeek" | "ratio" | "count";

export interface MetricDef {
  id: string;
  dimension: Dimension;
  unit: MetricUnit;
  /** The value that scores 100; values beyond it still score 100. */
  good: number;
  /** The value that scores 0. good < bad means lower is better. */
  bad: number;
}

export const METRICS = [
  { id: "acceptanceCriteria", dimension: "backlog", unit: "percent", good: 90, bad: 30 },
  { id: "estimated", dimension: "backlog", unit: "percent", good: 90, bad: 30 },
  { id: "stale", dimension: "backlog", unit: "percent", good: 5, bad: 50 },
  { id: "cycleTime", dimension: "flow", unit: "days", good: 5, bad: 30 },
  { id: "throughputStability", dimension: "flow", unit: "ratio", good: 0.3, bad: 1 },
  { id: "wipPerPerson", dimension: "flow", unit: "count", good: 1.5, bad: 4 },
  { id: "sprintDone", dimension: "predictability", unit: "percent", good: 90, bad: 50 },
  { id: "bugBalance", dimension: "quality", unit: "ratio", good: 1, bad: 0.5 },
  { id: "storiesWithTests", dimension: "quality", unit: "percent", good: 80, bad: 10 },
  { id: "deployFrequency", dimension: "delivery", unit: "perWeek", good: 5, bad: 0.25 },
  { id: "changeFailure", dimension: "delivery", unit: "percent", good: 15, bad: 50 },
  { id: "restoreTime", dimension: "delivery", unit: "hours", good: 24, bad: 168 },
  { id: "reviewTime", dimension: "review", unit: "hours", good: 24, bad: 120 },
  { id: "approvedByOthers", dimension: "review", unit: "percent", good: 90, bad: 40 },
] as const satisfies readonly MetricDef[];

export type MetricId = (typeof METRICS)[number]["id"];

/** Why a number has no value: the unit isn't a team, no deployment pipeline was chosen, nothing in the window, or no access. */
export const REASONS = ["teamOnly", "noPipeline", "noData", "noAccess"] as const;
export type Reason = (typeof REASONS)[number];

export type Measured = Partial<Record<MetricId, number | Reason>>;

const round1 = (value: number) => Math.round(value * 10) / 10;
const clamp = (value: number) => Math.max(0, Math.min(100, value));

/** 0 to 100, straight between the bad and the good bound. */
export function scoreMetric(def: Pick<MetricDef, "good" | "bad">, value: number): number {
  if (def.good === def.bad) return value === def.good ? 100 : 0;
  return Math.round(clamp(((value - def.bad) / (def.good - def.bad)) * 100));
}

/** Level 1 (initial) to 5 (optimizing), each a fifth of the score. */
export function levelOf(score: number): number {
  return Math.max(1, Math.min(5, Math.floor(score / 20) + 1));
}

export interface MetricResult {
  id: MetricId;
  value?: number;
  score?: number;
  reason?: Reason;
}

export interface DimensionResult {
  id: Dimension;
  score?: number;
  level?: number;
  metrics: MetricResult[];
}

export interface Assessment {
  dimensions: DimensionResult[];
  overall?: number;
  level?: number;
  /** Measured dimensions from weakest to strongest, at most three: where to improve first. */
  weakest: Dimension[];
}

export function assess(measured: Measured): Assessment {
  const dimensions = DIMENSIONS.map((dimension): DimensionResult => {
    const metrics = METRICS.filter((def) => def.dimension === dimension).map((def): MetricResult => {
      const value = measured[def.id];
      if (typeof value === "number" && Number.isFinite(value)) return { id: def.id, value: round1(value), score: scoreMetric(def, value) };
      return { id: def.id, reason: typeof value === "string" ? value : "noData" };
    });
    const scores = metrics.map((metric) => metric.score).filter((score): score is number => score !== undefined);
    if (!scores.length) return { id: dimension, metrics };
    const score = Math.round(scores.reduce((sum, value) => sum + value, 0) / scores.length);
    return { id: dimension, score, level: levelOf(score), metrics };
  });
  const scored = dimensions.filter((dimension) => dimension.score !== undefined);
  const overall = scored.length ? Math.round(scored.reduce((sum, dimension) => sum + dimension.score!, 0) / scored.length) : undefined;
  return {
    dimensions,
    ...(overall !== undefined ? { overall, level: levelOf(overall) } : {}),
    weakest: [...scored]
      .sort((a, b) => a.score! - b.score!)
      .filter((dimension) => dimension.score! < 80)
      .slice(0, 3)
      .map((dimension) => dimension.id),
  };
}

// ---- The calculations behind the numbers ----

export function median(values: readonly number[]): number | undefined {
  if (!values.length) return undefined;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

export const percent = (part: number, whole: number) => (whole ? (part / whole) * 100 : undefined);

/** How uneven weekly throughput is: the standard deviation of items closed per week over their mean. */
export function throughputVariation(closed: readonly number[], now: number, weeks: number): number | undefined {
  const week = 7 * 86_400_000;
  const counts = new Array<number>(weeks).fill(0);
  for (const at of closed) {
    const index = Math.floor((now - at) / week);
    if (index >= 0 && index < weeks) counts[index]++;
  }
  const mean = counts.reduce((sum, count) => sum + count, 0) / weeks;
  if (!mean) return undefined;
  const variance = counts.reduce((sum, count) => sum + (count - mean) ** 2, 0) / weeks;
  return Math.sqrt(variance) / mean;
}

export interface Run {
  finished: number;
  succeeded: boolean;
}

/** Deployments per week, the share that failed, and the mean hours from a failure to the next success. */
export function deliveryNumbers(runs: readonly Run[], days: number): { perWeek: number; failure?: number; restore?: number } {
  const sorted = [...runs].sort((a, b) => a.finished - b.finished);
  const succeeded = sorted.filter((run) => run.succeeded).length;
  const restores: number[] = [];
  let failedAt: number | undefined;
  for (const run of sorted) {
    if (!run.succeeded) failedAt ??= run.finished;
    else if (failedAt !== undefined) {
      restores.push((run.finished - failedAt) / 3_600_000);
      failedAt = undefined;
    }
  }
  return {
    perWeek: succeeded / (days / 7),
    ...(sorted.length ? { failure: percent(sorted.length - succeeded, sorted.length) } : {}),
    ...(restores.length ? { restore: restores.reduce((sum, value) => sum + value, 0) / restores.length } : {}),
  };
}

// ---- Monthly snapshots for the trend ----

export interface Snapshot {
  /** YYYY-MM */
  month: string;
  overall?: number;
  dimensions: Partial<Record<Dimension, number>>;
}

export function snapshotOf(month: string, assessment: Assessment): Snapshot {
  return {
    month,
    ...(assessment.overall !== undefined ? { overall: assessment.overall } : {}),
    dimensions: Object.fromEntries(
      assessment.dimensions.filter((dimension) => dimension.score !== undefined).map((dimension) => [dimension.id, dimension.score]),
    ),
  };
}

const isScore = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100;

/** Snapshots as stored in extension data, which any project member can write: only well-formed months and 0-100 scores. */
export function cleanSnapshots(value: unknown): Snapshot[] {
  if (!Array.isArray(value)) return [];
  return value.slice(-13).flatMap((entry): Snapshot[] => {
    if (!entry || typeof entry !== "object") return [];
    const raw = entry as { month?: unknown; overall?: unknown; dimensions?: unknown };
    if (typeof raw.month !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(raw.month)) return [];
    const dimensions = raw.dimensions && typeof raw.dimensions === "object" ? (raw.dimensions as Record<string, unknown>) : {};
    return [
      {
        month: raw.month,
        ...(isScore(raw.overall) ? { overall: raw.overall } : {}),
        dimensions: Object.fromEntries(DIMENSIONS.flatMap((id) => (isScore(dimensions[id]) ? [[id, dimensions[id]]] : []))),
      },
    ];
  });
}

/** Keeps one snapshot per month, the newest replacing the month's earlier one, for the last 13 months. */
export function withSnapshot(snapshots: readonly Snapshot[], snapshot: Snapshot): Snapshot[] {
  return [...snapshots.filter((entry) => entry.month !== snapshot.month), snapshot]
    .sort((a, b) => a.month.localeCompare(b.month))
    .slice(-13);
}

export function monthsBefore(month: string, count: number): string {
  const [year, number] = month.split("-").map(Number);
  const date = new Date(Date.UTC(year, number - 1 - count, 1));
  return date.toISOString().slice(0, 7);
}

export interface Trend {
  months: number;
  month: string;
  overall?: number;
  dimensions: Partial<Record<Dimension, number>>;
}

/** The scores 3, 6 and 12 months before, where a snapshot exists. */
export function trendOf(snapshots: readonly Snapshot[], month: string): Trend[] {
  return [3, 6, 12].flatMap((months) => {
    const wanted = monthsBefore(month, months);
    const found = snapshots.find((entry) => entry.month === wanted);
    return found
      ? [{ months, month: wanted, ...(found.overall !== undefined ? { overall: found.overall } : {}), dimensions: found.dimensions }]
      : [];
  });
}
